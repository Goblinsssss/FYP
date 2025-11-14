<?php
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

if (!isset($data['questionID']) || !isset($data['selectedID'])) {
    echo json_encode(['error' => 'Missing required fields']);
    exit;
}

$questionID = isset($data['questionID']) ? trim((string)$data['questionID']) : '';
// For fill-in-the-blank, selectedID can be a JSON string like '{"1":"answer"}', keep it as-is
$selectedID = isset($data['selectedID']) ? $data['selectedID'] : '';
// Only trim if it's a simple string (not JSON)
if (is_string($selectedID) && !empty($selectedID) && $selectedID[0] !== '{') {
    $selectedID = trim($selectedID);
}

/**
 * Normalize text for flexible comparison: removes extra spaces, converts to lowercase
 * Examples: "I love" -> "ilove", "I      Love" -> "ilove", "ILOVE" -> "ilove"
 */
function normalizeAnswer($text) {
    // Remove all spaces and convert to lowercase
    return strtolower(preg_replace('/\s+/', '', trim($text)));
}

try {
    // First, try to load the selected option (if provided) — this gives us the authoritative questionID
    $selectedOption = null;
    // Only check grammaroptions if selectedID is a simple string (not an array/JSON for fill-in-blank)
    if (!empty($selectedID) && is_string($selectedID) && $selectedID[0] !== '{') {
        $stmt = $conn->prepare("SELECT optionID, optionLabel, optionText, isCorrect, questionID FROM grammaroptions WHERE TRIM(optionID) = TRIM(?) LIMIT 1");
        if ($stmt) {
            $sid = trim($selectedID);
            $stmt->bind_param("s", $sid);
            $stmt->execute();
            $sres = $stmt->get_result();
            $selectedOption = $sres ? $sres->fetch_assoc() : null;
            $stmt->close();
        }
    }

    // Resolve question using selected option's questionID if available; otherwise use the provided questionID
    $resolvedQuestionID = $selectedOption && isset($selectedOption['questionID']) ? $selectedOption['questionID'] : $questionID;

    $stmt = $conn->prepare("SELECT questionID, correctAnswer, explanation, marks FROM grammarquestion WHERE TRIM(questionID) = TRIM(?) LIMIT 1");
    if (!$stmt) {
        throw new Exception("Failed to prepare question lookup: " . $conn->error);
    }
    $rqid = trim((string)$resolvedQuestionID);
    $stmt->bind_param("s", $rqid);
    $stmt->execute();
    $result = $stmt->get_result();
    $question = $result ? $result->fetch_assoc() : null;
    $stmt->close();

    // Final rescue: if still not found, try joining via optionID directly
    if (!$question && !empty($selectedID)) {
        $stmt = $conn->prepare(
            "SELECT gq.questionID, gq.correctAnswer, gq.explanation, gq.marks
             FROM grammaroptions go
             JOIN grammarquestion gq ON TRIM(go.questionID) = TRIM(gq.questionID)
             WHERE TRIM(go.optionID) = TRIM(?)
             LIMIT 1"
        );
        if ($stmt) {
            $sid = trim((string)$selectedID);
            $stmt->bind_param("s", $sid);
            $stmt->execute();
            $jres = $stmt->get_result();
            $question = $jres ? $jres->fetch_assoc() : null;
            $stmt->close();
        }
    }

    // If question still not found but we have the selected option, fall back to option correctness
    if (!$question && $selectedOption) {
        // Try to fetch the correct option for the same questionID (if any rows exist)
        $correctOption = null;
        if (!empty($selectedOption['questionID'])) {
            $stmt = $conn->prepare("SELECT optionID, optionLabel, optionText FROM grammaroptions WHERE questionID = ? AND isCorrect = 1 LIMIT 1");
            if ($stmt) {
                $stmt->bind_param("s", $selectedOption['questionID']);
                $stmt->execute();
                $cres = $stmt->get_result();
                $correctOption = $cres ? $cres->fetch_assoc() : null;
                $stmt->close();
            }
        }

        $isCorrect = (isset($selectedOption['isCorrect']) && ((int)$selectedOption['isCorrect'] === 1)) ? 1 : 0;
        echo json_encode([
            'isCorrect' => $isCorrect,
            'correctAnswer' => null,
            'explanation' => null,
            'marks' => 0,
            'correctOption' => $correctOption,
            'selectedOption' => $selectedOption,
            'note' => 'Answered via options fallback. grammarquestion row not found.'
        ]);
        $conn->close();
        exit();
    }

    // Fetch ALL options for this question (for fill-in-the-blank with multiple blanks)
    $allOptions = [];
    $stmt = $conn->prepare("SELECT optionID, optionLabel, optionText, isCorrect FROM grammaroptions WHERE TRIM(questionID) = TRIM(?) ORDER BY optionLabel");
    if ($stmt) {
        $stmt->bind_param("s", $question['questionID']);
        $stmt->execute();
        $optionsResult = $stmt->get_result();
        if ($optionsResult) {
            while ($row = $optionsResult->fetch_assoc()) {
                $allOptions[] = $row;
            }
        }
        $stmt->close();
    }

    // Fetch the correct option (if multiple-choice)
    $correctOption = null;
    $stmt = $conn->prepare("SELECT optionID, optionLabel, optionText FROM grammaroptions WHERE TRIM(questionID) = TRIM(?) AND isCorrect = 1 LIMIT 1");
    if ($stmt) {
        $stmt->bind_param("s", $question['questionID']);
        $stmt->execute();
        $correctResult = $stmt->get_result();
        if ($correctResult) {
            $correctOption = $correctResult->fetch_assoc();
        }
        $stmt->close();
    }

    // $selectedOption already loaded above (if provided)

    // Determine correctness (robust to spaces/format)
    $isCorrect = 0;
    $correctAnswerRaw = isset($question['correctAnswer']) ? (string)$question['correctAnswer'] : null;
    $correctAnswerTrim = $correctAnswerRaw !== null ? trim($correctAnswerRaw) : null;

    // Check if this is a fill-in-the-blank answer (JSON object format)
    $fillBlankAnswers = null;
    if (!empty($selectedID)) {
        // If it's already an array (from axios/JSON parsing), use it directly
        if (is_array($selectedID)) {
            $fillBlankAnswers = $selectedID;
        } 
        // If it's a JSON string, decode it
        elseif (is_string($selectedID)) {
            $decoded = json_decode($selectedID, true);
            if (is_array($decoded) && json_last_error() === JSON_ERROR_NONE) {
                $fillBlankAnswers = $decoded;
            }
        }
    }

    if ($fillBlankAnswers !== null && count($allOptions) > 0) {
        // FILL-IN-THE-BLANK: Check each blank answer against grammaroptions.optionText
        $allCorrect = true;
        $blankResults = [];
        
        foreach ($allOptions as $option) {
            $blankLabel = $option['optionLabel']; // e.g., "1", "2", "3"
            $correctText = trim($option['optionText']);
            $userAnswer = isset($fillBlankAnswers[$blankLabel]) ? trim($fillBlankAnswers[$blankLabel]) : '';
            
            // Normalize both for flexible comparison
            $normalizedCorrect = normalizeAnswer($correctText);
            $normalizedUser = normalizeAnswer($userAnswer);
            
            $blankCorrect = ($normalizedUser === $normalizedCorrect);
            
            $blankResults[] = [
                'blankLabel' => $blankLabel,
                'userAnswer' => $userAnswer,
                'correctAnswer' => $correctText,
                'isCorrect' => $blankCorrect
            ];
            
            if (!$blankCorrect) {
                $allCorrect = false;
            }
        }
        
        $isCorrect = $allCorrect ? 1 : 0;
        
        echo json_encode([
            'isCorrect' => $isCorrect,
            'correctAnswer' => null, // Not used for fill-in-the-blank
            'explanation' => $question['explanation'],
            'marks' => isset($question['marks']) ? (int)$question['marks'] : 0,
            'correctOption' => null,
            'selectedOption' => null,
            'fillBlankResults' => $blankResults,
            'allOptions' => $allOptions
        ]);
        $conn->close();
        exit();
        
    } elseif ($selectedOption) {
        // MULTIPLE CHOICE: Check selected option
        if (isset($selectedOption['isCorrect'])) {
            $isCorrect = ((int)$selectedOption['isCorrect'] === 1) ? 1 : 0;
        }
        // Fallback 1: compare option IDs if we know the correct option
        if ($isCorrect === 0 && $correctOption && isset($correctOption['optionID'])) {
            if ((string)$selectedOption['optionID'] === (string)$correctOption['optionID']) {
                $isCorrect = 1;
            }
        }
        // Fallback 2: compare trimmed labels with question.correctAnswer
        if ($isCorrect === 0 && $correctAnswerTrim !== null) {
            $selectedLabelTrim = trim((string)$selectedOption['optionLabel']);
            if (strcasecmp($selectedLabelTrim, $correctAnswerTrim) === 0) {
                $isCorrect = 1;
            }
        }
    } elseif ($correctAnswerTrim !== null) {
        $selectedRawTrim = trim((string)$selectedID);
        if (strcasecmp($selectedRawTrim, $correctAnswerTrim) === 0) {
            $isCorrect = 1;
        } elseif ($correctOption && isset($correctOption['optionID'])) {
            if ((string)$selectedRawTrim === (string)$correctOption['optionID']) {
                $isCorrect = 1;
            }
        }
    }

    echo json_encode([
        'isCorrect' => $isCorrect,
        'correctAnswer' => $question['correctAnswer'],
        'explanation' => $question['explanation'],
        'marks' => isset($question['marks']) ? (int)$question['marks'] : 0,
        'correctOption' => $correctOption,
        'selectedOption' => $selectedOption
    ]);
} catch (Exception $e) {
    echo json_encode([
        'error' => $e->getMessage(),
        'debug' => [
            'questionID' => isset($questionID) ? $questionID : null,
            'selectedID' => isset($selectedID) ? $selectedID : null
        ]
    ]);
}

$conn->close();
