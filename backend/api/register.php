<?php
require_once '../cors.php';  // Include CORS headers
require_once '../config.php';
require_once '../jwt.php';

if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    sendError('Method not allowed', 405);
}

$data = getJsonInput();
$email = $data['email'] ?? '';
$password = $data['password'] ?? '';
$name = $data['name'] ?? '';
$auth_provider = $data['auth_provider'] ?? 'local';
$google_id = $data['google_id'] ?? null;

if (empty($email)) {
    sendError('Email is required', 400);
}

if (!filter_var($email, FILTER_VALIDATE_EMAIL)) {
    sendError('Invalid email format', 400);
}

if ($auth_provider === 'local' && empty($password)) {
    sendError('Password is required', 400);
}

// Password strength validation (min 8, 1 upper, 1 lower, 1 digit, 1 special)
function isStrongPassword($pwd) {
    if (strlen($pwd) < 8) return false;
    if (!preg_match('/[A-Z]/', $pwd)) return false;
    if (!preg_match('/[a-z]/', $pwd)) return false;
    if (!preg_match('/\d/', $pwd)) return false;
    if (!preg_match('/[^A-Za-z0-9]/', $pwd)) return false;
    return true;
}

if ($auth_provider === 'local' && !isStrongPassword($password)) {
    sendError('Password must be at least 8 characters and include upper, lower, number, and special character.', 400);
}

$conn = getDBConnection();

// Check if user exists
$stmt = $conn->prepare('SELECT * FROM users WHERE email = ?');
$stmt->bind_param('s', $email);
$stmt->execute();
$result = $stmt->get_result();

if ($result->num_rows > 0) {
    sendError('User already exists', 409);
}

if ($auth_provider === 'local') {
    $hashedPassword = password_hash($password, PASSWORD_BCRYPT);
    
    // Generate unique userID
    $userId = generateUserID($conn);
    
    $stmt = $conn->prepare('INSERT INTO users (userID, email, password, name, auth_provider, google_id) VALUES (?, ?, ?, ?, ?, ?)');
    $stmt->bind_param('ssssss', $userId, $email, $hashedPassword, $name, $auth_provider, $google_id);
    
    if ($stmt->execute()) {
        $token = generateJWT([
            'id' => $userId,
            'email' => $email,
            'name' => $name,
            'role' => 'user',
            'exp' => time() + (24 * 60 * 60)
        ], JWT_SECRET);
        
        sendResponse([
            'success' => true,
            'message' => 'User registered successfully',
            'token' => $token,
            'user' => [
                'id' => $userId,
                'userID' => $userId,
                'email' => $email,
                'name' => $name,
                'role' => 'user',
                'auth_provider' => $auth_provider,
                'google_linked' => !empty($google_id)
            ]
        ], 201);
    } else {
        error_log('Registration error: ' . $stmt->error);
        sendError('Registration error', 500);
    }
} else {
    // Google auth registration - must have google_id
    if (empty($google_id)) {
        sendError('Google ID is required for Google registration', 400);
    }
    
    $hashedPassword = !empty($password) ? password_hash($password, PASSWORD_BCRYPT) : null;
    
    // Generate unique userID
    $userId = generateUserID($conn);
    
    $stmt = $conn->prepare('INSERT INTO users (userID, email, password, name, auth_provider, google_id) VALUES (?, ?, ?, ?, ?, ?)');
    $stmt->bind_param('ssssss', $userId, $email, $hashedPassword, $name, $auth_provider, $google_id);
    
    if ($stmt->execute()) {
        $token = generateJWT([
            'id' => $userId,
            'email' => $email,
            'name' => $name,
            'role' => 'user',
            'exp' => time() + (24 * 60 * 60)
        ], JWT_SECRET);
        
        sendResponse([
            'success' => true,
            'message' => 'User registered successfully with Google',
            'token' => $token,
            'user' => [
                'id' => $userId,
                'userID' => $userId,
                'email' => $email,
                'name' => $name,
                'role' => 'user',
                'auth_provider' => 'google',
                'google_linked' => true
            ]
        ], 201);
    } else {
        error_log('Registration error: ' . $stmt->error);
        sendError('Registration error', 500);
    }
}

$conn->close();
?>
