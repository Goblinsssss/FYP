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

if (!isset($data['quizQuestionID']) || !isset($data['selectedID'])) {
    echo json_encode(['error' => 'Missing required fields']);
    exit;
}

$quizQuestionID = isset($data['quizQuestionID']) ? trim((string)$data['quizQuestionID']) : '';
$selectedID = isset($data['selectedID']) ? trim((string)$data['selectedID']) : '';

try {
    // First, try to load the selected option
    $selectedOption = null;
    if (!empty($selectedID)) {
        $stmt = $conn->prepare("SELECT optionID, optionLabel, optionText, isCorrect, questionID FROM quizoptions WHERE TRIM(optionID) = TRIM(?) LIMIT 1");
        if ($stmt) {
            $sid = trim((string)$selectedID);
            $stmt->bind_param("s", $sid);
            $stmt->execute();
            $sres = $stmt->get_result();
            $selectedOption = $sres ? $sres->fetch_assoc() : null;
            $stmt->close();
        }
    }

    // Resolve question using selected option's questionID if available; otherwise use the provided quizQuestionID
    $resolvedQuestionID = $selectedOption && isset($selectedOption['questionID']) ? $selectedOption['questionID'] : $quizQuestionID;

    $stmt = $conn->prepare("SELECT quizQuestionID, correctAnswer, explanation, marks FROM quizquestion WHERE TRIM(quizQuestionID) = TRIM(?) LIMIT 1");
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
            "SELECT qq.quizQuestionID, qq.correctAnswer, qq.explanation, qq.marks
             FROM quizoptions qo
             JOIN quizquestion qq ON TRIM(qo.quizQuestionID) = TRIM(qq.quizQuestionID)
             WHERE TRIM(qo.optionID) = TRIM(?)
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
            $stmt = $conn->prepare("SELECT optionID, optionLabel, optionText FROM quizoptions WHERE questionID = ? AND isCorrect = 1 LIMIT 1");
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
            'note' => 'Answered via options fallback. quizquestion row not found.'
        ]);
        $conn->close();
        exit();
    }

    // Fetch the correct option (if multiple-choice)
    $correctOption = null;
    $stmt = $conn->prepare("SELECT optionID, optionLabel, optionText FROM quizoptions WHERE TRIM(questionID) = TRIM(?) AND isCorrect = 1 LIMIT 1");
    if ($stmt) {
        $stmt->bind_param("s", $question['quizQuestionID']);
        $stmt->execute();
        $correctResult = $stmt->get_result();
        if ($correctResult) {
            $correctOption = $correctResult->fetch_assoc();
        }
        $stmt->close();
    }

    // Determine correctness
    $isCorrect = 0;
    $correctAnswerRaw = isset($question['correctAnswer']) ? (string)$question['correctAnswer'] : null;
    $correctAnswerTrim = $correctAnswerRaw !== null ? trim($correctAnswerRaw) : null;

    if ($selectedOption) {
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
            'quizQuestionID' => isset($quizQuestionID) ? $quizQuestionID : null,
            'selectedID' => isset($selectedID) ? $selectedID : null
        ]
    ]);
}

$conn->close();
?>

