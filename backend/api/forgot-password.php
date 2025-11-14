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
require_once '../services/mail-service.php';

if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    sendError('Method not allowed', 405);
}

$data = getJsonInput();
$email = $data['email'] ?? '';

// Validation
if (empty($email)) {
    sendError('Email is required', 400);
}

if (!filter_var($email, FILTER_VALIDATE_EMAIL)) {
    sendError('Please enter a valid email address', 400);
}

$conn = getDBConnection();

// Ensure reset_token columns exist
$columns = [];
$res = $conn->query("SHOW COLUMNS FROM users");
if ($res) {
    while ($row = $res->fetch_assoc()) {
        $columns[$row['Field']] = true;
    }
}
if (!isset($columns['reset_token'])) {
    $conn->query("ALTER TABLE users ADD COLUMN reset_token VARCHAR(64) NULL DEFAULT NULL");
}
if (!isset($columns['reset_token_expiry'])) {
    $conn->query("ALTER TABLE users ADD COLUMN reset_token_expiry DATETIME NULL DEFAULT NULL");
}

// Check if email exists in database
$stmt = $conn->prepare('SELECT userID, name, email FROM users WHERE email = ?');
$stmt->bind_param('s', $email);
$stmt->execute();
$result = $stmt->get_result();

if ($result->num_rows === 0) {
    sendError('Email not found. Please enter a registered email address', 404);
}

$user = $result->fetch_assoc();

// Generate reset token (valid for 1 hour)
$resetToken = bin2hex(random_bytes(32));
$expiry = date('Y-m-d H:i:s', strtotime('+1 hour'));

// Store reset token in database
$updateStmt = $conn->prepare('UPDATE users SET reset_token = ?, reset_token_expiry = ? WHERE userID = ?');
$updateStmt->bind_param('sss', $resetToken, $expiry, $user['userID']);
$updateStmt->execute();

// Send reset email
$resetLink = "http://localhost:5173/reset-password?token=" . $resetToken;
$subject = "Password Reset Request - Our Grammar";
$message = "
<html>
<head>
    <style>
        body { font-family: Arial, sans-serif; line-height: 1.6; color: #333; }
        .container { max-width: 600px; margin: 0 auto; padding: 20px; }
        .header { background: linear-gradient(135deg, #667eea 0%, #764ba2 100%); color: white; padding: 30px; text-align: center; border-radius: 10px 10px 0 0; }
        .content { background: #f9f9f9; padding: 30px; border-radius: 0 0 10px 10px; }
        .button { display: inline-block; background: #667eea; color: white; padding: 12px 30px; text-decoration: none; border-radius: 5px; margin: 20px 0; }
        .footer { text-align: center; margin-top: 20px; color: #666; font-size: 12px; }
    </style>
</head>
<body>
    <div class='container'>
        <div class='header'>
            <h1>Password Reset Request</h1>
        </div>
        <div class='content'>
            <p>Hi {$user['name']},</p>
            <p>We received a request to reset your password for your Our Grammar account.</p>
            <p>Click the button below to reset your password. This link will expire in 1 hour.</p>
            <p style='text-align: center;'>
                <a href='{$resetLink}' class='button'>Reset Password</a>
            </p>
            <p>Or copy and paste this link into your browser:</p>
            <p style='word-break: break-all; background: white; padding: 10px; border-radius: 5px;'>{$resetLink}</p>
            <p><strong>If you didn't request this password reset, please ignore this email.</strong> Your password will remain unchanged.</p>
        </div>
        <div class='footer'>
            <p>© " . date('Y') . " Our Grammar. All rights reserved.</p>
        </div>
    </div>
</body>
</html>
";

// Send email using MailService
$mailService = new MailService();
$emailSent = false;

try {
    if (method_exists($mailService, 'send')) {
        // Use reflection to call private send method
        $reflection = new ReflectionClass($mailService);
        $method = $reflection->getMethod('send');
        $method->setAccessible(true);
        $emailSent = $method->invoke($mailService, $email, $user['name'], $subject, $message);
    }
} catch (Exception $e) {
    error_log('Email send error: ' . $e->getMessage());
}

if ($emailSent) {
    sendResponse([
        'success' => true,
        'message' => 'Password reset link has been sent to your email. Please check your inbox.'
    ]);
} else {
    sendError('Failed to send reset email. Please try again later.', 500);
}

$conn->close();
?>
