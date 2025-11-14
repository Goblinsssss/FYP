<?php
header('Content-Type: application/json');
header('Access-Control-Allow-Origin: http://localhost:5173');
header('Access-Control-Allow-Credentials: true');
header('Access-Control-Allow-Methods: POST, OPTIONS');
header('Access-Control-Allow-Headers: Content-Type, Authorization');

if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
    http_response_code(200);
    exit();
}

require_once '../config.php';
require_once '../jwt.php';

// Get Authorization header
$authHeader = null;
$userID = null;

if (isset($_SERVER['HTTP_AUTHORIZATION'])) {
    $authHeader = $_SERVER['HTTP_AUTHORIZATION'];
} elseif (isset($_SERVER['REDIRECT_HTTP_AUTHORIZATION'])) {
    $authHeader = $_SERVER['REDIRECT_HTTP_AUTHORIZATION'];
} elseif (function_exists('apache_request_headers')) {
    $requestHeaders = apache_request_headers();
    $requestHeaders = array_combine(array_map('ucwords', array_keys($requestHeaders)), array_values($requestHeaders));
    if (isset($requestHeaders['Authorization'])) {
        $authHeader = $requestHeaders['Authorization'];
    }
}

if (!$authHeader) {
    http_response_code(401);
    echo json_encode(['success' => false, 'error' => 'Unauthorized']);
    exit();
}

$token = str_replace('Bearer ', '', $authHeader);
try {
    $decoded = verifyJWT($token, JWT_SECRET);
    if ($decoded && isset($decoded['id'])) {
        $userID = $decoded['id'];
    } else {
        http_response_code(401);
        echo json_encode(['success' => false, 'error' => 'Invalid token']);
        exit();
    }
} catch (Exception $e) {
    http_response_code(401);
    echo json_encode(['success' => false, 'error' => 'Invalid token']);
    exit();
}

$data = json_decode(file_get_contents("php://input"), true);
$taskID = $data['taskID'] ?? null;

if (!$taskID) {
    http_response_code(400);
    echo json_encode(['success' => false, 'error' => 'Task ID is required']);
    exit();
}

$conn = getDBConnection();

try {
    // Check if task table exists
    $tableCheck = $conn->query("SHOW TABLES LIKE 'task'");
    if ($tableCheck->num_rows === 0) {
        http_response_code(404);
        echo json_encode(['success' => false, 'error' => 'Challenges feature is not available yet']);
        exit();
    }
    
    // Check if challenge exists and is active
    $challengeStmt = $conn->prepare("SELECT * FROM task WHERE taskID = ? AND isActive = 1");
    $challengeStmt->bind_param("s", $taskID);
    $challengeStmt->execute();
    $challengeResult = $challengeStmt->get_result();
    
    if ($challengeResult->num_rows === 0) {
        http_response_code(404);
        echo json_encode(['success' => false, 'error' => 'Challenge not found or inactive']);
        exit();
    }
    
    $challenge = $challengeResult->fetch_assoc();
    $challengeStmt->close();
    
    // Check if usertask table exists
    $userTaskTableCheck = $conn->query("SHOW TABLES LIKE 'usertask'");
    if ($userTaskTableCheck->num_rows === 0) {
        http_response_code(500);
        echo json_encode(['success' => false, 'error' => 'Challenge tracking is not available yet']);
        exit();
    }
    
    // Check if user already has an active/in_progress instance (not completed)
    $existingStmt = $conn->prepare("SELECT * FROM usertask WHERE userID = ? AND taskID = ? AND isCompleted = 0");
    $existingStmt->bind_param("ss", $userID, $taskID);
    $existingStmt->execute();
    $existingResult = $existingStmt->get_result();
    
    if ($existingResult->num_rows > 0) {
        // User already has this challenge in progress
        $existingRow = $existingResult->fetch_assoc();
        echo json_encode([
            'success' => true,
            'message' => 'Challenge already in progress',
            'userTaskID' => $existingRow['userTaskID']
        ]);
        $existingStmt->close();
        $conn->close();
        exit();
    }
    $existingStmt->close();
    
    // Generate userTaskID (format: UTASKAA0001 - 11 characters)
    $idStmt = $conn->query("SELECT userTaskID FROM usertask ORDER BY userTaskID DESC LIMIT 1");
    $lastID = 'UTASKAA0000';
    if ($idStmt && $idStmt->num_rows > 0) {
        $row = $idStmt->fetch_assoc();
        if ($row && isset($row['userTaskID'])) {
            $lastID = $row['userTaskID'];
        }
    }
    // Extract number from UTASKAA0001 format (last 4 digits)
    $number = intval(substr($lastID, -4)) + 1;
    $newUserTaskID = 'UTASKAA' . str_pad($number, 4, '0', STR_PAD_LEFT);
    
    // Calculate startDate and endDate based on taskType (both as datetime)
    $startDate = date('Y-m-d H:i:s'); // Current datetime
    $endDate = $startDate;
    
    if ($challenge['taskType'] === 'daily') {
        // End date is end of today (23:59:59)
        $endDate = date('Y-m-d 23:59:59');
    } elseif ($challenge['taskType'] === 'weekly') {
        // End date is end of 7th day from start (23:59:59)
        $endDate = date('Y-m-d 23:59:59', strtotime('+7 days'));
    } else {
        // For challenge type, set to a far future date
        $endDate = date('Y-m-d 23:59:59', strtotime('+365 days'));
    }
    
    // Insert new usertask record
    $insertStmt = $conn->prepare("INSERT INTO usertask (userTaskID, userID, taskID, progressValue, isCompleted, startDate, endDate) VALUES (?, ?, ?, 0, 0, ?, ?)");
    $insertStmt->bind_param("sssss", $newUserTaskID, $userID, $taskID, $startDate, $endDate);
    
    if ($insertStmt->execute()) {
        echo json_encode([
            'success' => true,
            'message' => 'Challenge started successfully',
            'userTaskID' => $newUserTaskID
        ]);
    } else {
        throw new Exception("Failed to start challenge: " . $conn->error);
    }
    
    $insertStmt->close();
    
} catch (Exception $e) {
    http_response_code(500);
    echo json_encode([
        'success' => false,
        'error' => $e->getMessage()
    ]);
}

$conn->close();
?>

