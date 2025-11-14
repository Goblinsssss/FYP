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

// Get Authorization header for current user
$authHeader = null;
$currentUserID = null;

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

// Try to get current user ID if token is provided
if ($authHeader) {
    $token = str_replace('Bearer ', '', $authHeader);
    try {
        $decoded = verifyJWT($token, JWT_SECRET);
        if ($decoded && isset($decoded['id'])) {
            $currentUserID = $decoded['id'];
        }
    } catch (Exception $e) {
        // Continue without current user ID if token is invalid
    }
}

$conn = getDBConnection();

// Get parameters
$type = isset($_GET['type']) ? $_GET['type'] : 'xp'; // 'xp' or 'badges'
$page = isset($_GET['page']) ? (int)$_GET['page'] : 1;
$page = max(1, $page); // Ensure page is at least 1
$limit = 10; // 10 items per page
$offset = ($page - 1) * $limit;

try {
    $leaderboard = [];
    $total = 0;
    $currentUserRank = null;
    
    if ($type === 'xp') {
        // Get total count for XP leaderboard
        $xpCountSql = "SELECT COUNT(DISTINCT u.userID) as total
                       FROM users u
                       WHERE u.isActive = 1";
        $xpCountResult = $conn->query($xpCountSql);
        $total = $xpCountResult->fetch_assoc()['total'] ?? 0;
        
        // Get XP Leaderboard (ranked by total_xp) - only top 10 for current page
        $xpSql = "SELECT 
                    u.userID,
                    u.name,
                    u.total_xp,
                    u.learning_level,
                    COUNT(DISTINCT ua.achievementID) as badgeCount
                FROM users u
                LEFT JOIN userachievement ua ON u.userID = ua.userID
                WHERE u.isActive = 1
                GROUP BY u.userID, u.name, u.total_xp, u.learning_level
                ORDER BY u.total_xp DESC, u.name ASC
                LIMIT ? OFFSET ?";
        
        $xpStmt = $conn->prepare($xpSql);
        $xpStmt->bind_param("ii", $limit, $offset);
        $xpStmt->execute();
        $xpResult = $xpStmt->get_result();
        
        if (!$xpResult) {
            throw new Exception("XP Query failed: " . $conn->error);
        }
        
        $xpRank = $offset + 1; // Start rank from offset
        
        while ($row = $xpResult->fetch_assoc()) {
            $userID = $row['userID'];
            $isCurrentUser = ($currentUserID && $userID === $currentUserID);
            
            $leaderboard[] = [
                'rank' => $xpRank,
                'userID' => $userID,
                'name' => $row['name'],
                'totalXP' => (int)($row['total_xp'] ?? 0),
                'badgeCount' => (int)($row['badgeCount'] ?? 0),
                'learningLevel' => $row['learning_level'] ?? 'Beginner',
                'isCurrentUser' => $isCurrentUser
            ];
            
            if ($isCurrentUser) {
                $currentUserRank = $xpRank;
            }
            
            $xpRank++;
        }
        $xpStmt->close();
        
        // If current user is not in current page, get their rank separately
        if ($currentUserID && !$currentUserRank) {
            $allUsersXPSql = "SELECT 
                                 u.userID,
                                 u.name,
                                 u.total_xp,
                                 u.learning_level,
                                 COUNT(DISTINCT ua.achievementID) as badgeCount
                             FROM users u
                             LEFT JOIN userachievement ua ON u.userID = ua.userID
                             WHERE u.isActive = 1
                             GROUP BY u.userID, u.name, u.total_xp, u.learning_level
                             ORDER BY u.total_xp DESC, u.name ASC";
            
            $allUsersXPResult = $conn->query($allUsersXPSql);
            $calcXPRank = 1;
            
            while ($userRow = $allUsersXPResult->fetch_assoc()) {
                if ($userRow['userID'] === $currentUserID) {
                    $currentUserRank = $calcXPRank;
                    break;
                }
                $calcXPRank++;
            }
        }
        
    } else if ($type === 'badges') {
        // Get total count for badge leaderboard (users with badges > 0)
        $badgeCountSql = "SELECT COUNT(*) as total
                          FROM (
                              SELECT u.userID
                              FROM users u
                              LEFT JOIN userachievement ua ON u.userID = ua.userID
                              WHERE u.isActive = 1
                              GROUP BY u.userID
                              HAVING COUNT(DISTINCT ua.achievementID) > 0
                          ) as badgeUsers";
        $badgeCountResult = $conn->query($badgeCountSql);
        $total = $badgeCountResult->fetch_assoc()['total'] ?? 0;
        
        // Get Badge Leaderboard (ranked by badge count) - only top 10 for current page
        $badgeSql = "SELECT 
                        u.userID,
                        u.name,
                        u.total_xp,
                        u.learning_level,
                        COUNT(DISTINCT ua.achievementID) as badgeCount
                    FROM users u
                    LEFT JOIN userachievement ua ON u.userID = ua.userID
                    WHERE u.isActive = 1
                    GROUP BY u.userID, u.name, u.total_xp, u.learning_level
                    HAVING COUNT(DISTINCT ua.achievementID) > 0
                    ORDER BY badgeCount DESC, u.total_xp DESC, u.name ASC
                    LIMIT ? OFFSET ?";
        
        $badgeStmt = $conn->prepare($badgeSql);
        $badgeStmt->bind_param("ii", $limit, $offset);
        $badgeStmt->execute();
        $badgeResult = $badgeStmt->get_result();
        
        if (!$badgeResult) {
            throw new Exception("Badge Query failed: " . $conn->error);
        }
        
        $badgeRank = $offset + 1; // Start rank from offset
        
        while ($row = $badgeResult->fetch_assoc()) {
            $userID = $row['userID'];
            $isCurrentUser = ($currentUserID && $userID === $currentUserID);
            
            $leaderboard[] = [
                'rank' => $badgeRank,
                'userID' => $userID,
                'name' => $row['name'],
                'totalXP' => (int)($row['total_xp'] ?? 0),
                'badgeCount' => (int)($row['badgeCount'] ?? 0),
                'learningLevel' => $row['learning_level'] ?? 'Beginner',
                'isCurrentUser' => $isCurrentUser
            ];
            
            if ($isCurrentUser) {
                $currentUserRank = $badgeRank;
            }
            
            $badgeRank++;
        }
        $badgeStmt->close();
        
        // If current user is not in current page, get their rank separately
        if ($currentUserID && !$currentUserRank) {
            $allUsersBadgeSql = "SELECT 
                                   u.userID,
                                   u.name,
                                   u.total_xp,
                                   u.learning_level,
                                   COUNT(DISTINCT ua.achievementID) as badgeCount
                               FROM users u
                               LEFT JOIN userachievement ua ON u.userID = ua.userID
                               WHERE u.isActive = 1
                               GROUP BY u.userID, u.name, u.total_xp, u.learning_level
                               HAVING COUNT(DISTINCT ua.achievementID) > 0
                               ORDER BY badgeCount DESC, u.total_xp DESC, u.name ASC";
            
            $allUsersBadgeResult = $conn->query($allUsersBadgeSql);
            $calcBadgeRank = 1;
            
            while ($userRow = $allUsersBadgeResult->fetch_assoc()) {
                if ($userRow['userID'] === $currentUserID) {
                    $currentUserRank = $calcBadgeRank;
                    break;
                }
                $calcBadgeRank++;
            }
        }
    } else {
        throw new Exception("Invalid leaderboard type. Must be 'xp' or 'badges'");
    }
    
    $totalPages = ceil($total / $limit);
    
    echo json_encode([
        'success' => true,
        'leaderboard' => $leaderboard,
        'currentUserRank' => $currentUserRank,
        'pagination' => [
            'currentPage' => $page,
            'totalPages' => $totalPages,
            'totalItems' => $total,
            'itemsPerPage' => $limit,
            'hasNextPage' => $page < $totalPages,
            'hasPreviousPage' => $page > 1
        ],
        'type' => $type
    ]);
    
} catch (Exception $e) {
    http_response_code(500);
    echo json_encode(['error' => $e->getMessage()]);
}

$conn->close();
?>

