<?php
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

// Handle file upload for badge icon
function handleBadgeUpload() {
    if (!isset($_FILES['badgeIcon']) || $_FILES['badgeIcon']['error'] === UPLOAD_ERR_NO_FILE) {
        return null; // No file uploaded
    }
    
    $file = $_FILES['badgeIcon'];
    
    // Check for upload errors
    if ($file['error'] !== UPLOAD_ERR_OK) {
        throw new Exception('File upload error: ' . $file['error']);
    }
    
    // Validate file type
    $allowedTypes = ['image/jpeg', 'image/jpg', 'image/png', 'image/gif', 'image/svg+xml', 'image/webp'];
    $fileType = mime_content_type($file['tmp_name']);
    
    if (!in_array($fileType, $allowedTypes)) {
        throw new Exception('Invalid file type. Only images are allowed (JPEG, PNG, GIF, SVG, WebP)');
    }
    
    // Validate file size (max 5MB)
    $maxSize = 5 * 1024 * 1024; // 5MB in bytes
    if ($file['size'] > $maxSize) {
        throw new Exception('File size exceeds 5MB limit');
    }
    
    // Generate unique filename
    $extension = pathinfo($file['name'], PATHINFO_EXTENSION);
    $filename = 'badge_' . time() . '_' . uniqid() . '.' . $extension;
    
    // Upload directory
    $uploadDir = '../uploads/badges/';
    $uploadPath = $uploadDir . $filename;
    
    // Move uploaded file
    if (!move_uploaded_file($file['tmp_name'], $uploadPath)) {
        throw new Exception('Failed to move uploaded file');
    }
    
    // Return relative path for database storage
    return 'uploads/badges/' . $filename;
}

// Create new achievement with file upload
function createAchievementWithUpload($conn) {
    try {
        // Validate required fields
        if (!isset($_POST['requirement']) || trim($_POST['requirement']) === '') {
            http_response_code(400);
            echo json_encode(['error' => 'Requirement is required']);
            return;
        }
        
        if (!isset($_POST['description']) || trim($_POST['description']) === '') {
            http_response_code(400);
            echo json_encode(['error' => 'Description is required']);
            return;
        }
        
        if (!isset($_POST['xpReward']) || !is_numeric($_POST['xpReward'])) {
            http_response_code(400);
            echo json_encode(['error' => 'Valid XP Reward is required']);
            return;
        }
        
        if (!isset($_POST['adminID']) || trim($_POST['adminID']) === '') {
            http_response_code(400);
            echo json_encode(['error' => 'Admin ID is required']);
            return;
        }
        
        // Handle badge icon upload
        $badgeIcon = handleBadgeUpload();
        
        if (!$badgeIcon) {
            http_response_code(400);
            echo json_encode(['error' => 'Badge icon file is required']);
            return;
        }
        
        // Trim inputs
        $requirement = trim($_POST['requirement']);
        $description = trim($_POST['description']);
        $xpReward = intval($_POST['xpReward']);
        $adminID = trim($_POST['adminID']);
        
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
                'achievementID' => $newAchievementID,
                'badgeIcon' => $badgeIcon
            ]);
        } else {
            http_response_code(500);
            echo json_encode(['error' => 'Failed to create achievement: ' . $stmt->error]);
        }
        
        $stmt->close();
        
    } catch (Exception $e) {
        http_response_code(400);
        echo json_encode(['error' => $e->getMessage()]);
    }
}

// Update achievement with optional file upload
function updateAchievementWithUpload($conn, $achievementID) {
    try {
        // Check if achievement exists
        $checkStmt = $conn->prepare("SELECT achievementID, badgeIcon FROM achievement WHERE achievementID = ?");
        $checkStmt->bind_param("s", $achievementID);
        $checkStmt->execute();
        $result = $checkStmt->get_result();
        
        if ($result->num_rows === 0) {
            http_response_code(404);
            echo json_encode(['error' => 'Achievement not found']);
            return;
        }
        
        $existingAchievement = $result->fetch_assoc();
        $checkStmt->close();
        
        // Validate required fields
        if (!isset($_POST['requirement']) || trim($_POST['requirement']) === '') {
            http_response_code(400);
            echo json_encode(['error' => 'Requirement is required']);
            return;
        }
        
        if (!isset($_POST['description']) || trim($_POST['description']) === '') {
            http_response_code(400);
            echo json_encode(['error' => 'Description is required']);
            return;
        }
        
        if (!isset($_POST['xpReward']) || !is_numeric($_POST['xpReward'])) {
            http_response_code(400);
            echo json_encode(['error' => 'Valid XP Reward is required']);
            return;
        }
        
        if (!isset($_POST['adminID']) || trim($_POST['adminID']) === '') {
            http_response_code(400);
            echo json_encode(['error' => 'Admin ID is required']);
            return;
        }
        
        // Handle badge icon upload (optional for update)
        $badgeIcon = handleBadgeUpload();
        
        // If no new file uploaded, keep existing badge icon
        if (!$badgeIcon) {
            $badgeIcon = $existingAchievement['badgeIcon'];
        } else {
            // Delete old badge file if it exists and a new one is uploaded
            $oldBadgePath = '../' . $existingAchievement['badgeIcon'];
            if (file_exists($oldBadgePath)) {
                unlink($oldBadgePath);
            }
        }
        
        // Trim inputs
        $requirement = trim($_POST['requirement']);
        $description = trim($_POST['description']);
        $xpReward = intval($_POST['xpReward']);
        $adminID = trim($_POST['adminID']);
        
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
            echo json_encode([
                'message' => 'Achievement updated successfully',
                'badgeIcon' => $badgeIcon
            ]);
        } else {
            http_response_code(500);
            echo json_encode(['error' => 'Failed to update achievement: ' . $stmt->error]);
        }
        
        $stmt->close();
        
    } catch (Exception $e) {
        http_response_code(400);
        echo json_encode(['error' => $e->getMessage()]);
    }
}

// Route handling
if ($method === 'POST') {
    createAchievementWithUpload($conn);
} elseif ($method === 'PUT' && isset($_GET['achievementID'])) {
    updateAchievementWithUpload($conn, $_GET['achievementID']);
} else {
    http_response_code(405);
    echo json_encode(['error' => 'Method not allowed']);
}

$conn->close();
?>
