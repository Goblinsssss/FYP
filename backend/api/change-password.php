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

$data = getJsonInput();
$currentPassword = $data['currentPassword'] ?? '';
$newPassword = $data['newPassword'] ?? '';
$confirmPassword = $data['confirmPassword'] ?? '';

// Validation
if (empty($newPassword)) {
    sendError('New password is required', 400);
}

if (empty($confirmPassword)) {
    sendError('Password confirmation is required', 400);
}

if ($newPassword !== $confirmPassword) {
    sendError('New password and confirmation do not match', 400);
}

// Password strength validation
function isStrongPassword($pwd) {
    if (strlen($pwd) < 8) return false;
    if (!preg_match('/[A-Z]/', $pwd)) return false;
    if (!preg_match('/[a-z]/', $pwd)) return false;
    if (!preg_match('/\d/', $pwd)) return false;
    if (!preg_match('/[^A-Za-z0-9]/', $pwd)) return false;
    return true;
}

if (!isStrongPassword($newPassword)) {
    sendError('Password must be at least 8 characters and include upper, lower, number, and special character', 400);
}

$conn = getDBConnection();
$userId = $userData['id'];

// Get current user data
$stmt = $conn->prepare('SELECT password, auth_provider FROM users WHERE userID = ?');
$stmt->bind_param('s', $userId);
$stmt->execute();
$result = $stmt->get_result();

if ($result->num_rows === 0) {
    sendError('User not found', 404);
}

$user = $result->fetch_assoc();

// If user has a password, verify it
if (!empty($user['password'])) {
    // Verify current password
    if (!password_verify($currentPassword, $user['password'])) {
        sendError('Current password is incorrect', 401);
    }
} else {
    // For users without a password (e.g., Google users), current password field is optional
    // But if provided, we should still require it for security
    // In this case, we'll skip verification for users setting password for the first time
}


// Hash new password
$hashedPassword = password_hash($newPassword, PASSWORD_BCRYPT);

// Update password
$updateStmt = $conn->prepare('UPDATE users SET password = ? WHERE userID = ?');
$updateStmt->bind_param('ss', $hashedPassword, $userId);

if ($updateStmt->execute()) {
    sendResponse([
        'success' => true,
        'message' => 'Password updated successfully'
    ]);
} else {
    sendError('Failed to update password', 500);
}

$conn->close();
?>
