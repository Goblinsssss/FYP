<?php
header('Access-Control-Allow-Origin: http://localhost:5173');
header('Access-Control-Allow-Methods: POST, OPTIONS');
header('Access-Control-Allow-Headers: Content-Type, Authorization');
header('Access-Control-Allow-Credentials: true');

if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
    http_response_code(200);
    exit();
}

require_once '../config.php';
require_once '../jwt.php';

if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    sendError('Method not allowed', 405);
}

// Verify JWT token
$headers = getallheaders();
$authHeader = $headers['Authorization'] ?? '';
if (!$authHeader || !preg_match('/Bearer\s+(.*)$/i', $authHeader, $matches)) {
    sendError('Unauthorized', 401);
}

$token = $matches[1];
$userData = verifyJWT($token, JWT_SECRET);
if (!$userData) {
    sendError('Invalid or expired token', 401);
}

// Get form data (multipart/form-data)
$name = $_POST['name'] ?? '';
$email = $_POST['email'] ?? '';
$removeProfilePic = $_POST['remove_profile_pic'] ?? false;

// Validation
if (empty($name)) {
    sendError('Name is required', 400);
}

if (empty($email)) {
    sendError('Email is required', 400);
}

if (!filter_var($email, FILTER_VALIDATE_EMAIL)) {
    sendError('Please enter a valid email address', 400);
}

$conn = getDBConnection();
$userId = $userData['id'];

// Check if email is already used by another account
$stmt = $conn->prepare('SELECT userID FROM users WHERE email = ? AND userID != ?');
$stmt->bind_param('ss', $email, $userId);
$stmt->execute();
$result = $stmt->get_result();

if ($result->num_rows > 0) {
    sendError('This email is already used by another account', 409);
}

// Handle profile picture upload or removal
$profilePicData = null;
$shouldRemovePic = false;

if ($removeProfilePic === 'true') {
    // User wants to remove the profile picture
    $shouldRemovePic = true;
} elseif (isset($_FILES['profile_pic']) && $_FILES['profile_pic']['error'] === UPLOAD_ERR_OK) {
    $allowedTypes = ['image/jpeg', 'image/png', 'image/gif', 'image/webp'];
    $fileType = $_FILES['profile_pic']['type'];
    
    if (!in_array($fileType, $allowedTypes)) {
        sendError('Invalid file type. Only JPG, PNG, GIF, and WEBP are allowed.', 400);
    }
    
    // Max 5MB
    if ($_FILES['profile_pic']['size'] > 5 * 1024 * 1024) {
        sendError('File size must be less than 5MB', 400);
    }
    
    // Read file content as binary
    $profilePicData = file_get_contents($_FILES['profile_pic']['tmp_name']);
}

// Update user profile
if ($shouldRemovePic) {
    // Remove profile picture (set to NULL)
    $updateStmt = $conn->prepare('UPDATE users SET name = ?, email = ?, profile_pic = NULL WHERE userID = ?');
    $updateStmt->bind_param('sss', $name, $email, $userId);
} elseif ($profilePicData !== null) {
    // Update with profile picture
    $updateStmt = $conn->prepare('UPDATE users SET name = ?, email = ?, profile_pic = ? WHERE userID = ?');
    $updateStmt->bind_param('ssss', $name, $email, $profilePicData, $userId);
} else {
    // Update without profile picture (keep existing)
    $updateStmt = $conn->prepare('UPDATE users SET name = ?, email = ? WHERE userID = ?');
    $updateStmt->bind_param('sss', $name, $email, $userId);
}

if ($updateStmt->execute()) {
    // Get updated user data
    $stmt = $conn->prepare('SELECT userID, name, email, learning_level, total_xp, auth_provider, profile_pic FROM users WHERE userID = ?');
    $stmt->bind_param('s', $userId);
    $stmt->execute();
    $result = $stmt->get_result();
    $user = $result->fetch_assoc();
    
    // Convert profile_pic BLOB to base64 for frontend
    $profilePicBase64 = null;
    if ($user['profile_pic']) {
        $profilePicBase64 = 'data:image/jpeg;base64,' . base64_encode($user['profile_pic']);
    }
    
    // Generate new JWT with updated info
    $newToken = generateJWT([
        'id' => $user['userID'],
        'email' => $user['email'],
        'name' => $user['name'],
        'role' => 'user',
        'exp' => time() + (24 * 60 * 60)
    ], JWT_SECRET);
    
    sendResponse([
        'success' => true,
        'message' => 'Profile updated successfully',
        'token' => $newToken,
        'user' => [
            'id' => $user['userID'],
            'userID' => $user['userID'],
            'email' => $user['email'],
            'name' => $user['name'],
            'learning_level' => $user['learning_level'] ?? 'Beginner',
            'total_xp' => $user['total_xp'] ?? 0,
            'role' => 'user',
            'auth_provider' => $user['auth_provider'] ?? 'local',
            'profile_pic' => $profilePicBase64
        ]
    ]);
} else {
    sendError('Failed to update profile', 500);
}

$conn->close();
?>
