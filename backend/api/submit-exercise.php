<?php
// Set timezone to Malaysia
date_default_timezone_set('Asia/Kuala_Lumpur');
header('Content-Type: application/json');
// Basic CORS headers
header('Access-Control-Allow-Origin: http://localhost:5173');
header('Access-Control-Allow-Credentials: true');
header('Access-Control-Allow-Methods: POST, OPTIONS');
header('Access-Control-Allow-Headers: Content-Type, Authorization');

// Handle preflight OPTIONS request and exit early
if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
    // Let the browser know the allowed origins/methods/headers
    http_response_code(200);
    exit();
}

// Database connection via shared config helper
require_once '../config.php';
$conn = getDBConnection();

// Get POST data
$data = json_decode(file_get_contents("php://input"), true);

if (!isset($data['userID']) || !isset($data['exerciseID']) || !isset($data['answers']) || !isset($data['timeTaken'])) {
    echo json_encode(['error' => 'Missing required fields']);
    exit;
}

$userID = $data['userID'];
$exerciseID = $data['exerciseID'];
$answers = is_array($data['answers']) ? $data['answers'] : [];
$totalTimeTaken = isset($data['timeTaken']) ? (int)$data['timeTaken'] : 0; // Total time in seconds

function generateSequentialId($conn, $table, $column, $prefix, $digits) {
    $like = $prefix . '%';
    $sql = sprintf(
        "SELECT %s FROM %s WHERE %s LIKE ? ORDER BY %s DESC LIMIT 1",
        $column,
        $table,
        $column,
        $column
    );

    $stmt = $conn->prepare($sql);
    if (!$stmt) {
        throw new Exception("Failed to prepare ID lookup: " . $conn->error);
    }

    $stmt->bind_param("s", $like);
    $stmt->execute();
    $result = $stmt->get_result();
    $row = $result ? $result->fetch_assoc() : null;
    $stmt->close();

    $lastID = $row[$column] ?? null;
    $pattern = '/^' . preg_quote($prefix, '/') . '(\\d{' . $digits . '})$/';
    if ($lastID && preg_match($pattern, $lastID, $matches)) {
        $nextNumber = (int)$matches[1] + 1;
    } else {
        $nextNumber = 1;
    }

    $nextId = $prefix . str_pad((string)$nextNumber, $digits, '0', STR_PAD_LEFT);

    if (trim($nextId) === '') {
        throw new Exception("Failed to generate ID for {$table}. Generated value was empty.");
    }

    return $nextId;
}

try {

    // Start transaction
    $conn->begin_transaction();

    $currentStep = 'initializing';
    $debugQuestionID = null;
    $debugAnswerID = null;
    $questions = [];

    // Load all questions for this exercise once
    $currentStep = 'loading_questions';
    $stmt = $conn->prepare("SELECT questionID, correctAnswer, marks FROM grammarquestion WHERE exerciseID = ? ORDER BY questionID ASC");
    if (!$stmt) {
        throw new Exception("Failed to load questions: " . $conn->error);
    }
    $stmt->bind_param("s", $exerciseID);
    $stmt->execute();
    $result = $stmt->get_result();
    while ($row = $result->fetch_assoc()) {
        $questions[] = $row;
    }
    $stmt->close();

    if (count($questions) === 0) {
        throw new Exception("No questions found for exercise {$exerciseID}");
    }

    // 1. Create attempt record
    $attemptDate = date('Y-m-d H:i:s');
    $attemptID = generateSequentialId($conn, 'exerciseattempt', 'attemptID', 'EATTAA', 5);
    $currentStep = 'inserting_attempt';
    error_log("submit-exercise: generated attemptID={$attemptID}");
    
    // Check if this is first attempt for this exercise (to determine if score should be added)
    $stmtCheck = $conn->prepare("SELECT COUNT(*) as cnt FROM exerciseattempt WHERE userID = ? AND exerciseID = ?");
    $stmtCheck->bind_param("ss", $userID, $exerciseID);
    $stmtCheck->execute();
    $checkRes = $stmtCheck->get_result();
    $checkRow = $checkRes ? $checkRes->fetch_assoc() : null;
    $isFirstAttempt = ($checkRow && $checkRow['cnt'] == 0);
    $stmtCheck->close();
    
    $stmt = $conn->prepare("INSERT INTO exerciseattempt (attemptID, userID, exerciseID, attemptDate, score, timeTaken) VALUES (?, ?, ?, ?, ?, ?)");
    $initialScore = 0;
    $stmt->bind_param("ssssii", $attemptID, $userID, $exerciseID, $attemptDate, $initialScore, $totalTimeTaken);
    
    if (!$stmt->execute()) {
        throw new Exception("Failed to create attempt {$attemptID} for user {$userID}: " . $stmt->error);
    }
    
    $stmt->close();

    // Normalize answers by resolving placeholder keys (e.g., q-0) to real questionIDs via optionIDs
    $answersByQuestionId = [];
    $answersByIndex = [];
    foreach ($answers as $key => $value) {
        if (!is_array($value)) { continue; }

        $keyStr = trim((string)$key);
        if (preg_match('/^q-(\d+)$/i', $keyStr, $m)) {
            $answersByIndex[(int)$m[1]] = $value; // remember placeholder order
        }

        // Accept real grammar question IDs directly (e.g., GQUESAA0001)
        if ($keyStr !== '' && preg_match('/^[A-Za-z]*\d+$/', $keyStr) && str_starts_with($keyStr, 'GQUES')) {
            $answersByQuestionId[$keyStr] = $value;
            continue;
        }

        // Try to resolve via selectedID -> grammaroptions -> questionID
        $selectedVal = isset($value['selectedID']) ? (string)$value['selectedID'] : '';
        if ($selectedVal !== '') {
            $stmt = $conn->prepare("SELECT questionID FROM grammaroptions WHERE TRIM(optionID) = TRIM(?) LIMIT 1");
            if ($stmt) {
                $stmt->bind_param("s", $selectedVal);
                $stmt->execute();
                $r = $stmt->get_result();
                $row = $r ? $r->fetch_assoc() : null;
                $stmt->close();
                if ($row && isset($row['questionID'])) {
                    $answersByQuestionId[trim((string)$row['questionID'])] = $value;
                    continue;
                }
            }
        }
        // Fallback: explicit questionID inside value
        if (isset($value['questionID']) && !empty($value['questionID'])) {
            $answersByQuestionId[trim((string)$value['questionID'])] = $value;
        }
    }

    // 2. Save answers and calculate score
    $totalScore = 0;
    $correctCount = 0;
    $resolvedDebug = [];
    
    $qIndex = 0;
    foreach ($questions as $questionData) {
        $questionID = $questionData['questionID'];
        $answerData = isset($answersByQuestionId[$questionID]) && is_array($answersByQuestionId[$questionID])
            ? $answersByQuestionId[$questionID]
            : [];

        // Defensive: if still empty, scan original answers to find a match for this question
        if (empty($answerData) && is_array($answers)) {
            foreach ($answers as $rawKey => $rawVal) {
                if (!is_array($rawVal)) continue;
                $candSelected = isset($rawVal['selectedID']) ? (string)$rawVal['selectedID'] : '';
                $candLabel = isset($rawVal['selectedLabel']) ? trim((string)$rawVal['selectedLabel']) : '';
                $candTime = isset($rawVal['timeTaken']) ? (int)$rawVal['timeTaken'] : 0;

                $mappedQid = null;
                if ($candSelected !== '') {
                    $stmt = $conn->prepare("SELECT questionID FROM grammaroptions WHERE TRIM(optionID) = TRIM(?) LIMIT 1");
                    if ($stmt) {
                        $stmt->bind_param("s", $candSelected);
                        $stmt->execute();
                        $mr = $stmt->get_result();
                        $mrow = $mr ? $mr->fetch_assoc() : null;
                        $stmt->close();
                        if ($mrow && isset($mrow['questionID'])) {
                            $mappedQid = trim((string)$mrow['questionID']);
                        }
                    }
                }

                if ($mappedQid === $questionID) {
                    $answerData = $rawVal;
                    break;
                }

                if (empty($answerData) && $candSelected === '' && $candLabel !== '') {
                    // Try resolve by label for this specific question
                    $stmt = $conn->prepare("SELECT optionID FROM grammaroptions WHERE TRIM(questionID) = TRIM(?) AND TRIM(optionLabel) = TRIM(?) LIMIT 1");
                    if ($stmt) {
                        $stmt->bind_param("ss", $questionID, $candLabel);
                        $stmt->execute();
                        $lr = $stmt->get_result();
                        $lrow = $lr ? $lr->fetch_assoc() : null;
                        $stmt->close();
                        if ($lrow && isset($lrow['optionID'])) {
                            $answerData = [
                                'selectedID' => (string)$lrow['optionID'],
                                'selectedLabel' => $candLabel,
                                'timeTaken' => $candTime
                            ];
                            break;
                        }
                    }
                }
                // Extra fallback: raw entry explicitly declares questionID matching current question
                if (isset($rawVal['questionID']) && trim((string)$rawVal['questionID']) === $questionID) {
                    $answerData = $rawVal;
                    break;
                }
            }
        }
        // Final placeholder fallback by order (q-0 aligns to first question, etc.)
        if (empty($answerData) && isset($answersByIndex[$qIndex]) && is_array($answersByIndex[$qIndex])) {
            $answerData = $answersByIndex[$qIndex];
        }

        $selectedID = isset($answerData['selectedID']) ? (string)$answerData['selectedID'] : '';
        $selectedLabelFallback = isset($answerData['selectedLabel']) ? trim((string)$answerData['selectedLabel']) : '';
        $clientIsCorrect = isset($answerData['isCorrect']) ? (bool)$answerData['isCorrect'] : null;
        $questionTimeTaken = isset($answerData['timeTaken']) ? (int)$answerData['timeTaken'] : 0;

        $marks = isset($questionData['marks']) ? (int)$questionData['marks'] : 0;
        $correctAnswer = $questionData['correctAnswer'];
        $isCorrect = 0;

        // Determine if the selected answer corresponds to an option
        $selectedOption = null;
        if (!empty($selectedID)) {
            $stmt = $conn->prepare("SELECT optionID, optionLabel, optionText, isCorrect FROM grammaroptions WHERE TRIM(optionID) = TRIM(?) LIMIT 1");
            $stmt->bind_param("s", $selectedID);
            $stmt->execute();
            $selectedOptionResult = $stmt->get_result();
            if ($selectedOptionResult) {
                $selectedOption = $selectedOptionResult->fetch_assoc();
            }
            $stmt->close();
        }
        // Fallback: resolve option by label if ID missing but label provided
        if (!$selectedOption && $selectedLabelFallback !== '') {
            $stmt = $conn->prepare("SELECT optionID, optionLabel, optionText, isCorrect FROM grammaroptions WHERE TRIM(questionID) = TRIM(?) AND TRIM(optionLabel) = TRIM(?) LIMIT 1");
            if ($stmt) {
                $stmt->bind_param("ss", $questionID, $selectedLabelFallback);
                $stmt->execute();
                $selectedOptionResult = $stmt->get_result();
                if ($selectedOptionResult) {
                    $selectedOption = $selectedOptionResult->fetch_assoc();
                    if ($selectedOption && empty($selectedID)) {
                        $selectedID = (string)$selectedOption['optionID'];
                    }
                }
                $stmt->close();
            }
        }

        // Check if selectedID is JSON (fill-in-the-blank with multiple blanks)
        // Do this check FIRST, before checking selectedOption or correctAnswer
        $isJsonFillBlank = false;
        $blankAnswers = [];
        
        // Handle both: already decoded array OR JSON string
        if (is_array($selectedID)) {
            $isJsonFillBlank = true;
            $blankAnswers = $selectedID;
        } elseif (is_string($selectedID)) {
            $typedTextRaw = trim($selectedID);
            if (!empty($typedTextRaw) && strlen($typedTextRaw) > 0 && $typedTextRaw[0] === '{') {
                // Try to decode as JSON
                $decoded = @json_decode($typedTextRaw, true);
                if (json_last_error() === JSON_ERROR_NONE && is_array($decoded)) {
                    $isJsonFillBlank = true;
                    $blankAnswers = $decoded;
                }
            }
        }
        
        if ($isJsonFillBlank) {
            // Handle fill-in-the-blank with multiple blanks
            // Get all options for this question, ordered by optionLabel
            $stmt = $conn->prepare("SELECT optionLabel, optionText FROM grammaroptions WHERE TRIM(questionID) = TRIM(?) ORDER BY optionLabel");
            if ($stmt) {
                $stmt->bind_param("s", $questionID);
                $stmt->execute();
                $optionsResult = $stmt->get_result();
                
                // Helper function to normalize text (same as check-answer.php)
                $normalizeAnswer = function($text) {
                    return strtolower(preg_replace('/\s+/', '', trim($text)));
                };
                
                $allCorrect = true;
                $blankCount = 0;
                
                while ($optionRow = $optionsResult->fetch_assoc()) {
                    $blankLabel = trim((string)$optionRow['optionLabel']); // "1", "2", "3"
                    $correctText = trim((string)$optionRow['optionText']);
                    $blankCount++;
                    
                    // Get user's answer for this blank
                    $userBlankAnswer = isset($blankAnswers[$blankLabel]) ? trim((string)$blankAnswers[$blankLabel]) : '';
                    
                    // Normalize both for flexible comparison (case + space insensitive)
                    $normalizedCorrect = $normalizeAnswer($correctText);
                    $normalizedUser = $normalizeAnswer($userBlankAnswer);
                    
                    // Compare normalized versions
                    if ($normalizedUser !== $normalizedCorrect) {
                        $allCorrect = false;
                        // Don't break - continue checking to validate all blanks
                    }
                }
                $stmt->close();
                
                // Only mark correct if all blanks were answered correctly
                $isCorrect = $allCorrect && $blankCount > 0 && $blankCount === count($blankAnswers) ? 1 : 0;
            }
        } else if ($selectedOption) {
            // Handle regular multiple choice option
            $selectedLabelTrim = trim((string)$selectedOption['optionLabel']);
            $correctAnswerTrim = trim((string)$correctAnswer);
            if ((int)$selectedOption['isCorrect'] === 1) {
                $isCorrect = 1;
            } else if ($correctAnswer !== null && strcasecmp($selectedLabelTrim, $correctAnswerTrim) === 0) {
                $isCorrect = 1;
            }
        } else if (!is_null($correctAnswer)) {
            // Try client-provided label
            if ($selectedLabelFallback !== '' && strcasecmp($selectedLabelFallback, trim((string)$correctAnswer)) === 0) {
                $isCorrect = 1;
            }
        }

        // Final safeguard: if client explicitly marked correct, respect it
        if ($clientIsCorrect === true) {
            $isCorrect = 1;
        }

        if ($isCorrect) {
            $correctCount++;
            $totalScore += max($marks, 0);
        }

        $debugQuestionID = $questionID;
        // Save answer record
        $answerID = generateSequentialId($conn, 'exerciseanswer', 'answerID', 'EANSAA', 5);
        $debugAnswerID = $answerID;
        $currentStep = "inserting_answer_{$questionID}";
        error_log("submit-exercise: generated answerID={$answerID} for question={$questionID}, selected={$selectedID}");
        $stmt = $conn->prepare("INSERT INTO exerciseanswer (answerID, attemptID, questionID, selectedID, timeTaken, isCorrected)
                                VALUES (?, ?, ?, ?, ?, ?)");
        $selectedID = (string)$selectedID; // ensure string for VARCHAR column
        $stmt->bind_param("ssssii", $answerID, $attemptID, $questionID, $selectedID, $questionTimeTaken, $isCorrect);
        
        if (!$stmt->execute()) {
            throw new Exception("Failed to save answer {$answerID} (question {$questionID}, selected {$selectedID}): " . $stmt->error);
        }
        $stmt->close();
        // Collect debug info for this question
        $resolvedDebug[] = [
            'questionID' => $questionID,
            'selectedID' => $selectedID,
            'selectedLabel' => $selectedLabelFallback,
            'timeTaken' => $questionTimeTaken,
            'isCorrected' => (int)$isCorrect
        ];
        $qIndex++;
    }

    // 3. Update attempt record with calculated score
    $currentStep = 'updating_attempt_score';
    $stmt = $conn->prepare("UPDATE exerciseattempt SET score = ? WHERE attemptID = ?");
    $stmt->bind_param("is", $totalScore, $attemptID);
    
    if (!$stmt->execute()) {
        throw new Exception("Failed to update score: " . $stmt->error);
    }
    $stmt->close();

    // Commit transaction
    $conn->commit();

    // CEFR Level Determination for Test Exercise when user learning_level is NULL
    $cefrResult = null;
    $isTestExercise = ($exerciseID === 'EXERAA00029');
    
    if ($isTestExercise) {
        // Check if user has no learning_level yet
        $stmtUser = $conn->prepare("SELECT learning_level FROM users WHERE userID = ? LIMIT 1");
        $stmtUser->bind_param("s", $userID);
        $stmtUser->execute();
        $userRes = $stmtUser->get_result();
        $userRow = $userRes ? $userRes->fetch_assoc() : null;
        $stmtUser->close();
        
        $currentLearningLevel = $userRow ? ($userRow['learning_level'] ?? null) : null;
        
        if ($currentLearningLevel === null || $currentLearningLevel === '') {
            // User has no level yet - perform CEFR evaluation
            // Build block scores: A1 (Q1-10), A2 (Q11-20), B1 (Q21-30), B2 (Q31-40), C1 (Q41-50), C2 (Q51-60)
            $blockScores = [
                'A1' => 0, 'A2' => 0, 'B1' => 0, 'B2' => 0, 'C1' => 0, 'C2' => 0
            ];
            
            foreach ($resolvedDebug as $idx => $qRes) {
                $qNum = $idx + 1; // 1-based question number
                $isCorrect = ($qRes['isCorrected'] === 1);
                
                if ($qNum >= 1 && $qNum <= 10) {
                    if ($isCorrect) $blockScores['A1']++;
                } elseif ($qNum >= 11 && $qNum <= 20) {
                    if ($isCorrect) $blockScores['A2']++;
                } elseif ($qNum >= 21 && $qNum <= 30) {
                    if ($isCorrect) $blockScores['B1']++;
                } elseif ($qNum >= 31 && $qNum <= 40) {
                    if ($isCorrect) $blockScores['B2']++;
                } elseif ($qNum >= 41 && $qNum <= 50) {
                    if ($isCorrect) $blockScores['C1']++;
                } elseif ($qNum >= 51 && $qNum <= 60) {
                    if ($isCorrect) $blockScores['C2']++;
                }
            }
            
            // Thresholds
            $passingThreshold = 6;
            $foundationThreshold = 4;
            
            // Determine highest passed level with continuity rule
            $levels = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'];
            $highestPassedLevel = null;
            $broken = false;
            
            foreach ($levels as $level) {
                $score = $blockScores[$level];
                
                if ($score < $foundationThreshold) {
                    // Break in continuity - stop here
                    $broken = true;
                    break;
                }
                
                if ($score >= $passingThreshold) {
                    // This level is passed
                    $highestPassedLevel = $level;
                }
            }
            
            // If broken early and no level passed yet, cap at Beginner
            if ($broken && $highestPassedLevel === null) {
                $finalCEFR = 'A1'; // Default to lowest
                $finalBand = 'Beginner';
            } else {
                // Use highest passed level, or default to A1 if none passed
                $finalCEFR = $highestPassedLevel ?? 'A1';
                
                // Map CEFR to band
                if (in_array($finalCEFR, ['A1', 'A2'])) {
                    $finalBand = 'Beginner';
                } elseif (in_array($finalCEFR, ['B1', 'B2'])) {
                    $finalBand = 'Intermediate';
                } else {
                    $finalBand = 'Advanced';
                }
            }
            
            // Update user's learning_level
            $stmtUpdate = $conn->prepare("UPDATE users SET learning_level = ? WHERE userID = ?");
            $stmtUpdate->bind_param("ss", $finalBand, $userID);
            $stmtUpdate->execute();
            $stmtUpdate->close();
            
            $cefrResult = [
                'cefrLevel' => $finalCEFR,
                'learningBand' => $finalBand,
                'blockScores' => $blockScores,
                'message' => "Your learning level has been set to {$finalBand} based on CEFR level {$finalCEFR}."
            ];
            
            error_log("CEFR Evaluation for user {$userID}: CEFR={$finalCEFR}, Band={$finalBand}, Scores=" . json_encode($blockScores));
        }
    }

    // Check and award achievements (skip score addition if not first attempt for non-test)
    require_once '../services/achievement-checker.php';
    $newAchievements = $isFirstAttempt ? checkAndAwardAchievements($conn, $userID) : [];

    // Check and update proficiency level (skip if not first attempt for non-test)
    require_once '../services/proficiency-checker.php';
    $levelUp = $isFirstAttempt ? checkAndUpdateProficiency($conn, $userID) : null;

    // Update challenge progress (skip if not first attempt)
    require_once '../services/challenge-tracker.php';
    $challengesUpdated = $isFirstAttempt ? updateChallengeProgress($conn, $userID, 'exercise') : [];

    $totalQuestions = count($questions);
    $percentage = $totalQuestions > 0 ? round(($correctCount / $totalQuestions) * 100, 2) : 0;

    $response = [
        'success' => true,
        'attemptID' => $attemptID,
        'score' => $totalScore,
        'correctCount' => $correctCount,
        'totalQuestions' => $totalQuestions,
        'percentage' => $percentage,
        'isFirstAttempt' => $isFirstAttempt,
        'questionResults' => $resolvedDebug, // Include per-question results
        'achievements' => $newAchievements,
        'levelUp' => $levelUp
    ];
    
    // Add CEFR result if applicable
    if ($cefrResult) {
        $response['cefrEvaluation'] = $cefrResult;
        $response['levelUp'] = [
            'leveledUp' => true,
            'newLevel' => $cefrResult['learningBand'],
            'message' => $cefrResult['message']
        ];
    }

    // Optional debug payload passthrough
    if (isset($data['debug']) && $data['debug']) {
        $response['debug'] = [
            'receivedAnswers' => $answers,
            'normalizedByQid' => $answersByQuestionId,
            'questionCount' => $totalQuestions,
            'resolved' => $resolvedDebug
        ];
    }

    echo json_encode($response);

} catch (Exception $e) {
    $conn->rollback();
    error_log('submit-exercise error: ' . $e->getMessage());
    echo json_encode([
        'error' => $e->getMessage(),
        'context' => isset($currentStep) ? $currentStep : null,
        'attemptID' => isset($attemptID) ? $attemptID : null,
        'lastAnswerID' => $debugAnswerID,
        'lastQuestionID' => $debugQuestionID
    ]);
}

$conn->close();
?>
