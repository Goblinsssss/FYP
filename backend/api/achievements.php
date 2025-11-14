<?php
// CORS headers - must be at the very top
header('Access-Control-Allow-Origin: http://localhost:5173');
header('Access-Control-Allow-Methods: GET, POST, PUT, PATCH, DELETE, OPTIONS');
header('Access-Control-Allow-Headers: Content-Type, Authorization');
header('Access-Control-Allow-Credentials: true');

// Handle preflight
if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
    http_response_code(200);
    exit();
}

header('Content-Type: application/json');

require_once '../config.php';

$method = $_SERVER['REQUEST_METHOD'];

// Handle preflight requests
if ($method === 'OPTIONS') {
    http_response_code(200);
    exit();
}

// Get database connection
$conn = getDBConnection();

if (!$conn) {
    http_response_code(500);
    echo json_encode(['error' => 'Database connection failed']);
    exit();
}

// Get all achievements
function getAllAchievements($conn) {
    $sql = "SELECT a.*, ad.email as adminEmail 
            FROM achievement a
            LEFT JOIN admin ad ON a.adminID = ad.adminID
            ORDER BY a.achievementID ASC";
    
    $result = $conn->query($sql);
    
    if (!$result) {
        http_response_code(500);
        echo json_encode(['error' => 'Query failed: ' . $conn->error]);
        return;
    }
    
    $achievements = [];
    while ($row = $result->fetch_assoc()) {
        $achievements[] = $row;
    }
    
    echo json_encode($achievements);
}

// Get single achievement by ID
function getSingleAchievement($conn, $achievementID) {
    $stmt = $conn->prepare("SELECT a.*, ad.email as adminEmail 
                            FROM achievement a
                            LEFT JOIN admin ad ON a.adminID = ad.adminID
                            WHERE a.achievementID = ?");
    
    if (!$stmt) {
        http_response_code(500);
        echo json_encode(['error' => 'Prepare failed: ' . $conn->error]);
        return;
    }
    
    $stmt->bind_param("s", $achievementID);
    $stmt->execute();
    $result = $stmt->get_result();
    
    if ($result->num_rows === 0) {
        http_response_code(404);
        echo json_encode(['error' => 'Achievement not found']);
        return;
    }
    
    $achievement = $result->fetch_assoc();
    echo json_encode($achievement);
    
    $stmt->close();
}

// Create new achievement
function createAchievement($conn) {
    $data = json_decode(file_get_contents("php://input"), true);
    
    // Validate required fields
    if (!isset($data['requirement']) || trim($data['requirement']) === '') {
        http_response_code(400);
        echo json_encode(['error' => 'Requirement is required']);
        return;
    }
    
    if (!isset($data['description']) || trim($data['description']) === '') {
        http_response_code(400);
        echo json_encode(['error' => 'Description is required']);
        return;
    }
    
    if (!isset($data['xpReward']) || !is_numeric($data['xpReward'])) {
        http_response_code(400);
        echo json_encode(['error' => 'Valid XP Reward is required']);
        return;
    }
    
    if (!isset($data['badgeIcon']) || trim($data['badgeIcon']) === '') {
        http_response_code(400);
        echo json_encode(['error' => 'Badge icon is required']);
        return;
    }
    
    if (!isset($data['adminID']) || trim($data['adminID']) === '') {
        http_response_code(400);
        echo json_encode(['error' => 'Admin ID is required']);
        return;
    }
    
    // Trim inputs
    $requirement = trim($data['requirement']);
    $description = trim($data['description']);
    $xpReward = intval($data['xpReward']);
    $badgeIcon = trim($data['badgeIcon']);
    $adminID = trim($data['adminID']);
    
    // Validate XP Reward minimum value
    if ($xpReward < 1) {
        http_response_code(400);
        echo json_encode(['error' => 'XP Reward must be at least 1']);
        return;
    }
    
    // Verify admin exists
    $checkAdmin = $conn->prepare("SELECT adminID FROM admin WHERE adminID = ?");
    $checkAdmin->bind_param("s", $adminID);
    $checkAdmin->execute();
    $checkAdmin->store_result();
    
    if ($checkAdmin->num_rows === 0) {
        http_response_code(400);
        echo json_encode(['error' => 'Invalid admin ID']);
        return;
    }
    $checkAdmin->close();
    
    // Generate new achievement ID
    $result = $conn->query("SELECT achievementID FROM achievement ORDER BY achievementID DESC LIMIT 1");
    $lastID = 'ACHVAA00000';
    
    if ($result && $result->num_rows > 0) {
        $row = $result->fetch_assoc();
        $lastID = $row['achievementID'];
    }
    
    // Extract number and increment
    $number = intval(substr($lastID, 6)) + 1;
    $newAchievementID = 'ACHVAA' . str_pad($number, 5, '0', STR_PAD_LEFT);
    
    // Insert achievement
    $stmt = $conn->prepare("INSERT INTO achievement (achievementID, adminID, requirement, description, xpReward, badgeIcon) 
                           VALUES (?, ?, ?, ?, ?, ?)");
    
    if (!$stmt) {
        http_response_code(500);
        echo json_encode(['error' => 'Prepare failed: ' . $conn->error]);
        return;
    }
    
    $stmt->bind_param("ssssis", $newAchievementID, $adminID, $requirement, $description, $xpReward, $badgeIcon);
    
    if ($stmt->execute()) {
        http_response_code(201);
        echo json_encode([
            'message' => 'Achievement created successfully',
            'achievementID' => $newAchievementID
        ]);
    } else {
        http_response_code(500);
        echo json_encode(['error' => 'Failed to create achievement: ' . $stmt->error]);
    }
    
    $stmt->close();
}

// Update achievement
function updateAchievement($conn, $achievementID) {
    $data = json_decode(file_get_contents("php://input"), true);
    
    // Verify achievement exists
    $checkStmt = $conn->prepare("SELECT achievementID FROM achievement WHERE achievementID = ?");
    $checkStmt->bind_param("s", $achievementID);
    $checkStmt->execute();
    $checkStmt->store_result();
    
    if ($checkStmt->num_rows === 0) {
        http_response_code(404);
        echo json_encode(['error' => 'Achievement not found']);
        return;
    }
    $checkStmt->close();
    
    // Validate required fields
    if (!isset($data['requirement']) || trim($data['requirement']) === '') {
        http_response_code(400);
        echo json_encode(['error' => 'Requirement is required']);
        return;
    }
    
    if (!isset($data['description']) || trim($data['description']) === '') {
        http_response_code(400);
        echo json_encode(['error' => 'Description is required']);
        return;
    }
    
    if (!isset($data['xpReward']) || !is_numeric($data['xpReward'])) {
        http_response_code(400);
        echo json_encode(['error' => 'Valid XP Reward is required']);
        return;
    }
    
    if (!isset($data['badgeIcon']) || trim($data['badgeIcon']) === '') {
        http_response_code(400);
        echo json_encode(['error' => 'Badge icon is required']);
        return;
    }
    
    if (!isset($data['adminID']) || trim($data['adminID']) === '') {
        http_response_code(400);
        echo json_encode(['error' => 'Admin ID is required']);
        return;
    }
    
    // Trim inputs
    $requirement = trim($data['requirement']);
    $description = trim($data['description']);
    $xpReward = intval($data['xpReward']);
    $badgeIcon = trim($data['badgeIcon']);
    $adminID = trim($data['adminID']);
    
    // Validate XP Reward minimum value
    if ($xpReward < 1) {
        http_response_code(400);
        echo json_encode(['error' => 'XP Reward must be at least 1']);
        return;
    }
    
    // Update achievement
    $stmt = $conn->prepare("UPDATE achievement 
                           SET requirement = ?, description = ?, xpReward = ?, badgeIcon = ?, adminID = ?
                           WHERE achievementID = ?");
    
    if (!$stmt) {
        http_response_code(500);
        echo json_encode(['error' => 'Prepare failed: ' . $conn->error]);
        return;
    }
    
    $stmt->bind_param("ssisss", $requirement, $description, $xpReward, $badgeIcon, $adminID, $achievementID);
    
    if ($stmt->execute()) {
        if ($stmt->affected_rows > 0) {
            echo json_encode(['message' => 'Achievement updated successfully']);
        } else {
            echo json_encode(['message' => 'No changes made']);
        }
    } else {
        http_response_code(500);
        echo json_encode(['error' => 'Failed to update achievement: ' . $stmt->error]);
    }
    
    $stmt->close();
}

// Delete achievement
function deleteAchievement($conn, $achievementID) {
    // Verify achievement exists
    $checkStmt = $conn->prepare("SELECT achievementID FROM achievement WHERE achievementID = ?");
    $checkStmt->bind_param("s", $achievementID);
    $checkStmt->execute();
    $checkStmt->store_result();
    
    if ($checkStmt->num_rows === 0) {
        http_response_code(404);
        echo json_encode(['error' => 'Achievement not found']);
        return;
    }
    $checkStmt->close();
    
    // Delete achievement
    $stmt = $conn->prepare("DELETE FROM achievement WHERE achievementID = ?");
    
    if (!$stmt) {
        http_response_code(500);
        echo json_encode(['error' => 'Prepare failed: ' . $conn->error]);
        return;
    }
    
    $stmt->bind_param("s", $achievementID);
    
    if ($stmt->execute()) {
        if ($stmt->affected_rows > 0) {
            echo json_encode(['message' => 'Achievement deleted successfully']);
        } else {
            http_response_code(404);
            echo json_encode(['error' => 'Achievement not found']);
        }
    } else {
        http_response_code(500);
        echo json_encode(['error' => 'Failed to delete achievement: ' . $stmt->error]);
    }
    
    $stmt->close();
}

// Route requests
switch ($method) {
    case 'GET':
        if (isset($_GET['achievementID'])) {
            getSingleAchievement($conn, $_GET['achievementID']);
        } else {
            getAllAchievements($conn);
        }
        break;
        
    case 'POST':
        createAchievement($conn);
        break;
        
    case 'PUT':
        if (isset($_GET['achievementID'])) {
            updateAchievement($conn, $_GET['achievementID']);
        } else {
            http_response_code(400);
            echo json_encode(['error' => 'Achievement ID is required for update']);
        }
        break;
        
    case 'DELETE':
        if (isset($_GET['achievementID'])) {
            deleteAchievement($conn, $_GET['achievementID']);
        } else {
            http_response_code(400);
            echo json_encode(['error' => 'Achievement ID is required for deletion']);
        }
        break;
        
    default:
        http_response_code(405);
        echo json_encode(['error' => 'Method not allowed']);
        break;
}

$conn->close();
?>
