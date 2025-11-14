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

if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    sendError('Method not allowed', 405);
}

$data = getJsonInput();
$token = $data['token'] ?? '';
$newPassword = $data['newPassword'] ?? '';
$confirmPassword = $data['confirmPassword'] ?? '';

// Validation
if (empty($token)) {
    sendError('Reset token is required', 400);
}

if (empty($newPassword)) {
    sendError('New password is required', 400);
}

if (empty($confirmPassword)) {
    sendError('Password confirmation is required', 400);
}

if ($newPassword !== $confirmPassword) {
    sendError('Passwords do not match', 400);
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

// Find user with valid reset token
$stmt = $conn->prepare('SELECT userID, reset_token_expiry FROM users WHERE reset_token = ?');
$stmt->bind_param('s', $token);
$stmt->execute();
$result = $stmt->get_result();

if ($result->num_rows === 0) {
    sendError('Invalid reset token', 400);
}

$user = $result->fetch_assoc();

// Check if token has expired
$expiry = new DateTime($user['reset_token_expiry']);
$now = new DateTime();

if ($now > $expiry) {
    sendError('Reset token has expired. Please request a new password reset', 400);
}

// Hash new password
$hashedPassword = password_hash($newPassword, PASSWORD_BCRYPT);

// Update password and clear reset token
$updateStmt = $conn->prepare('UPDATE users SET password = ?, reset_token = NULL, reset_token_expiry = NULL WHERE userID = ?');
$updateStmt->bind_param('ss', $hashedPassword, $user['userID']);

if ($updateStmt->execute()) {
    sendResponse([
        'success' => true,
        'message' => 'Password has been reset successfully. You can now login with your new password.'
    ]);
} else {
    sendError('Failed to reset password. Please try again', 500);
}

$conn->close();
?>
