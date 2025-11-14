<?php
header('Content-Type: application/json');
header('Access-Control-Allow-Origin: http://localhost:5173');
header('Access-Control-Allow-Credentials: true');
header('Access-Control-Allow-Methods: GET, OPTIONS');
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

if ($authHeader) {
    $token = str_replace('Bearer ', '', $authHeader);
    try {
        $decoded = verifyJWT($token, JWT_SECRET);
        if ($decoded && isset($decoded['id'])) {
            $userID = $decoded['id'];
        }
    } catch (Exception $e) {
        // Continue without user ID
    }
}

$conn = getDBConnection();

try {
    // Check if task table exists
    $tableCheck = $conn->query("SHOW TABLES LIKE 'task'");
    if ($tableCheck->num_rows === 0) {
        // Table doesn't exist, return empty array
        echo json_encode([
            'success' => true,
            'challenges' => []
        ]);
        $conn->close();
        exit();
    }
    
    // Get all active challenges
    $challengesSql = "SELECT 
                        taskID,
                        adminID,
                        title,
                        description,
                        taskType,
                        targetValue,
                        rewardPoints,
                        isActive,
                        createdAt,
                        updatedAt
                      FROM task
                      WHERE isActive = 1
                      ORDER BY taskType ASC, createdAt DESC";
    
    $result = $conn->query($challengesSql);
    
    if (!$result) {
        throw new Exception("Query failed: " . $conn->error);
    }
    
    $challenges = [];
    while ($row = $result->fetch_assoc()) {
        $challenge = [
            'taskID' => $row['taskID'],
            'title' => $row['title'],
            'description' => $row['description'],
            'taskType' => $row['taskType'],
            'targetValue' => (int)$row['targetValue'],
            'rewardPoints' => (int)$row['rewardPoints'],
            'status' => 'available' // Default status
        ];
        
        // Get user's progress if logged in
        if ($userID) {
            // Check if this is a login streak challenge (by checking title/description)
            $isLoginStreakChallenge = (
                stripos($row['title'], 'login') !== false || 
                stripos($row['title'], 'streak') !== false ||
                stripos($row['description'], 'login') !== false || 
                stripos($row['description'], 'streak') !== false
            );
            
            // Check if usertask table exists
            $userTaskTableCheck = $conn->query("SHOW TABLES LIKE 'usertask'");
            if ($userTaskTableCheck->num_rows > 0) {
                $progressSql = "SELECT 
                                  userTaskID,
                                  progressValue,
                                  isCompleted,
                                  startDate,
                                  endDate
                                FROM usertask
                                WHERE userID = ? AND taskID = ?
                                ORDER BY startDate DESC
                                LIMIT 1";
                
                $progressStmt = $conn->prepare($progressSql);
                $progressStmt->bind_param("ss", $userID, $row['taskID']);
                $progressStmt->execute();
                $progressResult = $progressStmt->get_result();
                
                if ($progressRow = $progressResult->fetch_assoc()) {
                    // Convert isCompleted (0/1) to status string
                    if ($progressRow['isCompleted'] == 1) {
                        $challenge['status'] = 'completed';
                    } else {
                        $challenge['status'] = 'in_progress';
                    }
                    
                    // For login streak challenges, get actual login_streak from users table
                    if ($isLoginStreakChallenge) {
                        $userStmt = $conn->prepare("SELECT login_streak FROM users WHERE userID = ?");
                        $userStmt->bind_param("s", $userID);
                        $userStmt->execute();
                        $userResult = $userStmt->get_result();
                        if ($userRow = $userResult->fetch_assoc()) {
                            $currentLoginStreak = (int)($userRow['login_streak'] ?? 0);
                            $challenge['progress'] = $currentLoginStreak;
                            
                            // Update usertask.progressValue to match current login streak
                            $updateStmt = $conn->prepare("UPDATE usertask SET progressValue = ? WHERE userTaskID = ?");
                            $updateStmt->bind_param("is", $currentLoginStreak, $progressRow['userTaskID']);
                            $updateStmt->execute();
                            $updateStmt->close();
                        }
                        $userStmt->close();
                    } else {
                        // For other challenges, use progressValue from usertask
                        $challenge['progress'] = (int)$progressRow['progressValue'];
                    }
                    
                    $challenge['startedAt'] = $progressRow['startDate'];
                    $challenge['endDate'] = $progressRow['endDate'];
                    
                    // Check if challenge expired (for daily/weekly)
                    if ($challenge['status'] === 'in_progress') {
                        $now = new DateTime();
                        $endDate = new DateTime($progressRow['endDate']);
                        
                        if ($now > $endDate) {
                            $challenge['status'] = 'expired';
                        }
                    }
                    
                    // Check if challenge is completed (progress >= target)
                    if ($challenge['status'] === 'in_progress' && $challenge['progress'] >= $challenge['targetValue']) {
                        $challenge['status'] = 'completed';
                        // Update isCompleted flag in database
                        $completeStmt = $conn->prepare("UPDATE usertask SET isCompleted = 1 WHERE userTaskID = ?");
                        $completeStmt->bind_param("s", $progressRow['userTaskID']);
                        $completeStmt->execute();
                        $completeStmt->close();
                    }
                } else {
                    // No usertask record yet, but for login streak challenges, show current streak
                    if ($isLoginStreakChallenge) {
                        $userStmt = $conn->prepare("SELECT login_streak FROM users WHERE userID = ?");
                        $userStmt->bind_param("s", $userID);
                        $userStmt->execute();
                        $userResult = $userStmt->get_result();
                        if ($userRow = $userResult->fetch_assoc()) {
                            $challenge['progress'] = (int)($userRow['login_streak'] ?? 0);
                        } else {
                            $challenge['progress'] = 0;
                        }
                        $userStmt->close();
                    } else {
                        $challenge['progress'] = 0;
                    }
                }
                
                $progressStmt->close();
            } else {
                // usertask table doesn't exist, but we can still show login streak for login challenges
                if ($isLoginStreakChallenge) {
                    $userStmt = $conn->prepare("SELECT login_streak FROM users WHERE userID = ?");
                    $userStmt->bind_param("s", $userID);
                    $userStmt->execute();
                    $userResult = $userStmt->get_result();
                    if ($userRow = $userResult->fetch_assoc()) {
                        $challenge['progress'] = (int)($userRow['login_streak'] ?? 0);
                    } else {
                        $challenge['progress'] = 0;
                    }
                    $userStmt->close();
                } else {
                    $challenge['progress'] = 0;
                }
            }
        } else {
            $challenge['progress'] = 0;
        }
        
        $challenges[] = $challenge;
    }
    
    echo json_encode([
        'success' => true,
        'challenges' => $challenges
    ]);
    
} catch (Exception $e) {
    http_response_code(500);
    echo json_encode([
        'success' => false,
        'error' => $e->getMessage()
    ]);
}

$conn->close();
?>

