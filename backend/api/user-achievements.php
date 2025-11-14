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
    echo json_encode(['error' => 'Authorization header missing']);
    exit();
}

$token = str_replace('Bearer ', '', $authHeader);

try {
    $decoded = verifyJWT($token, JWT_SECRET);
    
    if (!$decoded) {
        http_response_code(401);
        echo json_encode(['error' => 'Invalid token']);
        exit();
    }
    
    $userID = $decoded['id'] ?? null;
    if (!$userID) {
        http_response_code(401);
        echo json_encode(['error' => 'Invalid token: missing user ID']);
        exit();
    }
    
    $conn = getDBConnection();
    
    // Get user's login streak for progress tracking
    $userStmt = $conn->prepare("SELECT login_streak FROM users WHERE userID = ?");
    $userStmt->bind_param("s", $userID);
    $userStmt->execute();
    $userResult = $userStmt->get_result();
    $user = $userResult->fetch_assoc();
    $loginStreak = (int)($user['login_streak'] ?? 0);
    $userStmt->close();
    
    // Get user's earned achievements
    $stmt = $conn->prepare("
        SELECT 
            a.achievementID,
            a.requirement,
            a.description,
            a.xpReward,
            a.badgeIcon,
            ua.dateEarned
        FROM userachievement ua
        JOIN achievement a ON ua.achievementID = a.achievementID
        WHERE ua.userID = ?
        ORDER BY ua.dateEarned DESC
    ");
    
    if (!$stmt) {
        throw new Exception("Failed to prepare query: " . $conn->error);
    }
    
    $stmt->bind_param("s", $userID);
    $stmt->execute();
    $result = $stmt->get_result();
    
    $earnedAchievements = [];
    while ($row = $result->fetch_assoc()) {
        $earnedAchievements[] = $row;
    }
    $stmt->close();
    
    // Get all achievements to show locked ones
    $allStmt = $conn->query("SELECT * FROM achievement ORDER BY achievementID ASC");
    if (!$allStmt) {
        throw new Exception("Failed to fetch all achievements: " . $conn->error);
    }
    
    $allAchievements = [];
    $earnedIds = array_column($earnedAchievements, 'achievementID');
    
    while ($row = $allStmt->fetch_assoc()) {
        $earned = in_array($row['achievementID'], $earnedIds);
        $earnedDate = null;
        $progress = null;
        $progressTarget = null;
        
        if ($earned) {
            foreach ($earnedAchievements as $earnedAch) {
                if ($earnedAch['achievementID'] === $row['achievementID']) {
                    $earnedDate = $earnedAch['dateEarned'];
                    break;
                }
            }
        } else {
            // Calculate progress for locked achievements
            $requirement = strtolower(trim($row['requirement']));
            
            // Login streak progress (e.g., "Login 5 days in a row")
            if (preg_match('/login\s+(\d+)\s+day/i', $requirement, $matches)) {
                $targetDays = (int)$matches[1];
                $progress = $loginStreak;
                $progressTarget = $targetDays;
            }
        }
        
        $allAchievements[] = [
            'achievementID' => $row['achievementID'],
            'requirement' => $row['requirement'],
            'description' => $row['description'],
            'xpReward' => $row['xpReward'],
            'badgeIcon' => $row['badgeIcon'],
            'earned' => $earned,
            'earnedDate' => $earnedDate,
            'progress' => $progress,
            'progressTarget' => $progressTarget
        ];
    }
    
    echo json_encode([
        'success' => true,
        'earnedAchievements' => $earnedAchievements,
        'allAchievements' => $allAchievements,
        'totalEarned' => count($earnedAchievements),
        'totalAvailable' => count($allAchievements)
    ]);
    
    $conn->close();
    
} catch (Exception $e) {
    http_response_code(500);
    echo json_encode(['error' => $e->getMessage()]);
}
?>

