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
    http_response_code(200);
    exit();
}

// Database connection via shared config helper
require_once '../config.php';
$conn = getDBConnection();

// Get POST data
$data = json_decode(file_get_contents("php://input"), true);

if (!isset($data['userID']) || !isset($data['quizID']) || !isset($data['answers']) || !isset($data['timeTaken'])) {
    echo json_encode(['error' => 'Missing required fields']);
    exit;
}

$userID = $data['userID'];
$quizID = $data['quizID'];
$answers = is_array($data['answers']) ? $data['answers'] : [];
$totalTimeTaken = isset($data['timeTaken']) ? (int)$data['timeTaken'] : 0;
$streakBonus = isset($data['streakBonus']) ? (int)$data['streakBonus'] : 0;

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

    // Load all questions for this quiz once
    $currentStep = 'loading_questions';
    $stmt = $conn->prepare("SELECT quizQuestionID, correctAnswer, marks FROM quizquestion WHERE quizID = ? ORDER BY quizQuestionID ASC");
    if (!$stmt) {
        throw new Exception("Failed to load questions: " . $conn->error);
    }
    $stmt->bind_param("s", $quizID);
    $stmt->execute();
    $result = $stmt->get_result();
    while ($row = $result->fetch_assoc()) {
        $questions[] = $row;
    }
    $stmt->close();

    if (count($questions) === 0) {
        throw new Exception("No questions found for quiz {$quizID}");
    }

    // Check if this is user's FIRST attempt for this quiz (before creating new attempt)
    $hasAttemptStmt = $conn->prepare("SELECT 1 FROM quizattempt WHERE userID = ? AND quizID = ? LIMIT 1");
    $hasAttemptStmt->bind_param("ss", $userID, $quizID);
    $hasAttemptStmt->execute();
    $hasAttempt = $hasAttemptStmt->get_result()->fetch_assoc() ? true : false;
    $hasAttemptStmt->close();

    // 1. Create attempt record
    $dateAttempted = date('Y-m-d H:i:s');
    $attemptID = generateSequentialId($conn, 'quizattempt', 'attemptID', 'QATTAA', 5);
    $currentStep = 'inserting_attempt';
    error_log("submit-quiz: generated attemptID={$attemptID}");
    $stmt = $conn->prepare("INSERT INTO quizattempt (attemptID, userID, quizID, dateAttempted, score, timeTaken) VALUES (?, ?, ?, ?, ?, ?)");
    $initialScore = 0;
    $stmt->bind_param("ssssii", $attemptID, $userID, $quizID, $dateAttempted, $initialScore, $totalTimeTaken);
    
    if (!$stmt->execute()) {
        throw new Exception("Failed to create attempt {$attemptID} for user {$userID}: " . $stmt->error);
    }
    
    $stmt->close();

    // Normalize answers by resolving to questionIDs
    $answersByQuestionId = [];
    $answersByIndex = [];
    foreach ($answers as $key => $value) {
        if (!is_array($value)) { continue; }

        $keyStr = trim((string)$key);
        if (preg_match('/^q-(\d+)$/i', $keyStr, $m)) {
            $answersByIndex[(int)$m[1]] = $value;
        }

        // Accept real quiz question IDs directly (e.g., QQUESAA0001)
        if ($keyStr !== '' && preg_match('/^[A-Za-z]*\d+$/', $keyStr) && str_starts_with($keyStr, 'QQUESAA')) {
            $answersByQuestionId[$keyStr] = $value;
            continue;
        }

        // Try to resolve via selectedID -> quizoptions -> questionID
        $selectedVal = isset($value['selectedID']) ? (string)$value['selectedID'] : '';
        if ($selectedVal !== '') {
            $stmt = $conn->prepare("SELECT questionID FROM quizoptions WHERE TRIM(optionID) = TRIM(?) LIMIT 1");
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
        
        // Fallback: explicit quizQuestionID inside value
        if (isset($value['quizQuestionID']) && !empty($value['quizQuestionID'])) {
            $answersByQuestionId[trim((string)$value['quizQuestionID'])] = $value;
        }
    }

    // 2. Save answers and calculate score
    $totalScore = 0;
    $correctCount = 0;
    $resolvedDebug = [];
    
    $qIndex = 0;
    foreach ($questions as $questionData) {
        $questionID = $questionData['quizQuestionID'];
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
                    $stmt = $conn->prepare("SELECT questionID FROM quizoptions WHERE TRIM(optionID) = TRIM(?) LIMIT 1");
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
                    $stmt = $conn->prepare("SELECT optionID FROM quizoptions WHERE TRIM(questionID) = TRIM(?) AND TRIM(optionLabel) = TRIM(?) LIMIT 1");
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
                
                // Extra fallback: raw entry explicitly declares quizQuestionID matching current question
                if (isset($rawVal['quizQuestionID']) && trim((string)$rawVal['quizQuestionID']) === $questionID) {
                    $answerData = $rawVal;
                    break;
                }
            }
        }
        
        // Final placeholder fallback by order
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
            $stmt = $conn->prepare("SELECT optionID, optionLabel, optionText, isCorrect FROM quizoptions WHERE TRIM(optionID) = TRIM(?) LIMIT 1");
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
            $stmt = $conn->prepare("SELECT optionID, optionLabel, optionText, isCorrect FROM quizoptions WHERE TRIM(questionID) = TRIM(?) AND TRIM(optionLabel) = TRIM(?) LIMIT 1");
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

        if ($selectedOption) {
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
            } else {
                $isCorrect = (strcasecmp(trim((string)$selectedID), trim((string)$correctAnswer)) === 0) ? 1 : 0;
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
        $answerID = generateSequentialId($conn, 'quizanswer', 'answerID', 'QANSAA', 5);
        $debugAnswerID = $answerID;
        $currentStep = "inserting_answer_{$questionID}";
        error_log("submit-quiz: generated answerID={$answerID} for question={$questionID}, selected={$selectedID}");
        $stmt = $conn->prepare("INSERT INTO quizanswer (answerID, attemptID, questionID, selectedID, timeTaken, isCorrected)
                                VALUES (?, ?, ?, ?, ?, ?)");
        $selectedID = (string)$selectedID;
        $stmt->bind_param("ssssii", $answerID, $attemptID, $questionID, $selectedID, $questionTimeTaken, $isCorrect);
        
        if (!$stmt->execute()) {
            throw new Exception("Failed to save answer {$answerID} (question {$questionID}, selected {$selectedID}): " . $stmt->error);
        }
        $stmt->close();
        
        // Collect debug info for this question
        $resolvedDebug[] = [
            'quizQuestionID' => $questionID,
            'selectedID' => $selectedID,
            'selectedLabel' => $selectedLabelFallback,
            'timeTaken' => $questionTimeTaken,
            'isCorrected' => (int)$isCorrect
        ];
        $qIndex++;
    }

    // 3. Update attempt record with calculated score (including streak bonus)
    $currentStep = 'updating_attempt_score';
    $finalScore = $totalScore + $streakBonus; // Save total points = base score + streak bonus
    $stmt = $conn->prepare("UPDATE quizattempt SET score = ? WHERE attemptID = ?");
    $stmt->bind_param("is", $finalScore, $attemptID);
    
    if (!$stmt->execute()) {
        throw new Exception("Failed to update score: " . $stmt->error);
    }
    $stmt->close();

    // 4. Award XP to user (get xpReward from quiz table)
    $stmt = $conn->prepare("SELECT xpReward FROM quiz WHERE quizID = ?");
    $stmt->bind_param("s", $quizID);
    $stmt->execute();
    $quizResult = $stmt->get_result();
    $quizRow = $quizResult->fetch_assoc();
    $xpReward = isset($quizRow['xpReward']) ? (int)$quizRow['xpReward'] : 0;
    $stmt->close();

    // Only grant XP on the user's FIRST attempt for this quiz
    if (!$hasAttempt && $xpReward > 0 && $totalScore > 0) {
        // Award XP proportional to score INCLUDING streak bonus
        // Formula: (base_score + streak_bonus) / total_possible_marks × base_xp_reward
        $totalPossibleMarks = array_sum(array_column($questions, 'marks'));
        $scoreWithBonus = $totalScore + $streakBonus;
        $xpEarned = round(($scoreWithBonus / $totalPossibleMarks) * $xpReward);
        $stmt = $conn->prepare("UPDATE users SET total_xp = total_xp + ? WHERE userID = ?");
        $stmt->bind_param("is", $xpEarned, $userID);
        $stmt->execute();
        $stmt->close();
    } else {
        $xpEarned = 0;
    }

    // Commit transaction
    $conn->commit();

    // Check and award achievements
    require_once '../services/achievement-checker.php';
    $newAchievements = checkAndAwardAchievements($conn, $userID);

    // Check and update proficiency level
    require_once '../services/proficiency-checker.php';
    $levelUp = checkAndUpdateProficiency($conn, $userID);

    // Update challenge progress
    require_once '../services/challenge-tracker.php';
    $challengesUpdated = updateChallengeProgress($conn, $userID, 'quiz');

    $totalQuestions = count($questions);
    $percentage = $totalQuestions > 0 ? round(($correctCount / $totalQuestions) * 100, 2) : 0;

    $response = [
        'success' => true,
        'attemptID' => $attemptID,
        'score' => $totalScore,
        'streakBonus' => $streakBonus,
        'totalPoints' => $totalScore + $streakBonus,
        'correctCount' => $correctCount,
        'totalQuestions' => $totalQuestions,
        'percentage' => $percentage,
        'xpEarned' => $xpEarned ?? 0,
        'achievements' => $newAchievements,
        'levelUp' => $levelUp
    ];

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
    error_log('submit-quiz error: ' . $e->getMessage());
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

