<?php
// Enable error reporting for debugging
error_reporting(E_ALL);
ini_set('display_errors', 0);
ini_set('log_errors', 1);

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

require_once '../config.php';

$method = $_SERVER['REQUEST_METHOD'];
$conn = getDBConnection();

// Helper function to get Authorization header
function getAuthorizationHeader() {
    $headers = null;
    if (isset($_SERVER['HTTP_AUTHORIZATION'])) {
        $headers = $_SERVER['HTTP_AUTHORIZATION'];
    } elseif (isset($_SERVER['REDIRECT_HTTP_AUTHORIZATION'])) {
        $headers = $_SERVER['REDIRECT_HTTP_AUTHORIZATION'];
    } elseif (function_exists('apache_request_headers')) {
        $requestHeaders = apache_request_headers();
        $requestHeaders = array_combine(array_map('ucwords', array_keys($requestHeaders)), array_values($requestHeaders));
        if (isset($requestHeaders['Authorization'])) {
            $headers = $requestHeaders['Authorization'];
        }
    }
    return $headers;
}

// Validation functions
function validateName($name) {
    $trimmed = trim($name);
    if (strlen($trimmed) < 2 || strlen($trimmed) > 100) {
        return false;
    }
    // Only letters and spaces allowed
    return preg_match('/^[a-zA-Z\s]+$/', $trimmed);
}

function validateEmail($email) {
    $trimmed = trim($email);
    if (strlen($trimmed) > 100) {
        return false;
    }
    return filter_var($trimmed, FILTER_VALIDATE_EMAIL);
}

function validatePassword($password) {
    if (strlen($password) < 8 || strlen($password) > 255) {
        return false;
    }
    // Must contain at least one letter and one number
    $hasLetter = preg_match('/[a-zA-Z]/', $password);
    $hasNumber = preg_match('/[0-9]/', $password);
    return $hasLetter && $hasNumber;
}

function validateNumber($value, $min = 0, $max = 999999) {
    if (!is_numeric($value)) {
        return false;
    }
    $num = intval($value);
    return $num >= $min && $num <= $max && $num == $value; // Check if it's an integer
}

// Function to generate next custom User ID
function generateCustomUserID($conn) {
    $query = 'SELECT userID FROM users ORDER BY userID DESC LIMIT 1';
    $result = $conn->query($query);
    
    $nextNumber = 1;
    if ($result->num_rows > 0) {
        $row = $result->fetch_assoc();
        $lastID = $row['userID'];
        if ($lastID) {
            // Extract number from last ID (e.g., U2501AA0005 -> 5)
            $lastNumber = intval(substr($lastID, -4));
            $nextNumber = $lastNumber + 1;
        }
    }
    
    // Format: U2501AA0001
    return 'U2501AA' . str_pad($nextNumber, 4, '0', STR_PAD_LEFT);
}

// GET all users or single user
if ($method === 'GET') {
    // Check for action parameter
    $action = $_GET['action'] ?? '';
    
    if ($action === 'profile') {
        // Get current logged-in user profile
        $authHeader = getAuthorizationHeader();
        if (!$authHeader) {
            sendError('Authorization header missing', 401);
        }
        
        $token = str_replace('Bearer ', '', $authHeader);
        require_once '../jwt.php';
        
        try {
            $decoded = verifyJWT($token, JWT_SECRET);
            if (!$decoded) {
                sendError('Invalid token', 401);
            }
            
            $userId = $decoded['id'] ?? $decoded['userID'] ?? null;
            $role = $decoded['role'] ?? 'user';
            
            if (!$userId) {
                sendError('Invalid token: missing user ID', 401);
            }
            
            // Check if admin or regular user
            if ($role === 'admin' || $role === 'super_admin') {
                $stmt = $conn->prepare('SELECT adminID as id, email FROM admin WHERE adminID = ?');
                $stmt->bind_param('s', $userId);
                $stmt->execute();
                $result = $stmt->get_result();
                
                if ($result->num_rows === 0) {
                    sendError('Admin not found', 404);
                }
                
                $user = $result->fetch_assoc();
                sendResponse(['success' => true, 'user' => ['email' => $user['email']]]);
            } else {
                $stmt = $conn->prepare('SELECT userID, name as username, email, createdAt FROM users WHERE userID = ?');
                $stmt->bind_param('s', $userId);
                $stmt->execute();
                $result = $stmt->get_result();
                
                if ($result->num_rows === 0) {
                    sendError('User not found', 404);
                }
                
                $user = $result->fetch_assoc();
                sendResponse(['success' => true, 'user' => $user]);
            }
        } catch (Exception $e) {
            sendError('Invalid token: ' . $e->getMessage(), 401);
        }
        exit;
    }
    
    $pathInfo = $_SERVER['PATH_INFO'] ?? '';
    
    if (empty($pathInfo) || $pathInfo === '/') {
        // Get all users
        $query = 'SELECT userID, name, email, total_xp, login_streak, subscriptionTier, learning_level, lastLogin, createdAt, isActive FROM users ORDER BY userID DESC';
        $result = $conn->query($query);
        
        $users = [];
        while ($row = $result->fetch_assoc()) {
            $users[] = $row;
        }
        
        sendResponse($users);
    } else {
        // Get single user by ID
        $id = trim($pathInfo, '/');
        $stmt = $conn->prepare('SELECT userID, name, email, total_xp, login_streak, subscriptionTier, learning_level, lastLogin, createdAt, isActive FROM users WHERE userID = ?');
        $stmt->bind_param('s', $id);
        $stmt->execute();
        $result = $stmt->get_result();
        
        if ($result->num_rows === 0) {
            sendError('User not found', 404);
        }
        
        sendResponse($result->fetch_assoc());
    }
}

// POST - Create new user or change password
elseif ($method === 'POST') {
    // Check for action parameter
    $action = $_GET['action'] ?? '';
    
    if ($action === 'change-password') {
        // Change password for logged-in user
        $authHeader = getAuthorizationHeader();
        if (!$authHeader) {
            sendError('Authorization header missing', 401);
        }
        
        $token = str_replace('Bearer ', '', $authHeader);
        require_once '../jwt.php';
        
        try {
            $decoded = verifyJWT($token, JWT_SECRET);
            $userId = $decoded['userID'];
            
            $data = getJsonInput();
            $currentPassword = $data['currentPassword'] ?? '';
            $newPassword = $data['newPassword'] ?? '';
            
            if (empty($currentPassword) || empty($newPassword)) {
                sendError('Current and new passwords are required', 400);
            }
            
            // Validate new password
            if (!validatePassword($newPassword)) {
                sendError('New password must be 8-255 characters, with at least one letter and one number', 400);
            }
            
            // Get current password hash
            $stmt = $conn->prepare('SELECT password FROM users WHERE userID = ?');
            $stmt->bind_param('s', $userId);
            $stmt->execute();
            $result = $stmt->get_result();
            
            if ($result->num_rows === 0) {
                sendError('User not found', 404);
            }
            
            $user = $result->fetch_assoc();
            
            // Verify current password
            if (!password_verify($currentPassword, $user['password'])) {
                sendError('Current password is incorrect', 400);
            }
            
            // Hash new password
            $hashedPassword = password_hash($newPassword, PASSWORD_BCRYPT);
            
            // Update password
            $stmt = $conn->prepare('UPDATE users SET password = ?, lastLogin = NOW() WHERE userID = ?');
            $stmt->bind_param('ss', $hashedPassword, $userId);
            
            if ($stmt->execute()) {
                sendResponse(['success' => true, 'message' => 'Password changed successfully']);
            } else {
                sendError('Failed to change password', 500);
            }
        } catch (Exception $e) {
            sendError('Invalid token', 401);
        }
        exit;
    }
    
    // Handle unlock user action
    if ($action === 'unlock') {
        // Verify admin token
        $authHeader = getAuthorizationHeader();
        if (!$authHeader) {
            sendError('Authorization header missing', 401);
        }
        
        $token = str_replace('Bearer ', '', $authHeader);
        require_once '../jwt.php';
        
        try {
            $decoded = verifyJWT($token, JWT_SECRET);
            $role = $decoded['role'] ?? '';
            
            // Check if user is admin or super_admin
            if ($role !== 'admin' && $role !== 'super_admin') {
                sendError('Unauthorized - Admin access required', 403);
            }
            
            $data = getJsonInput();
            $userID = $data['userID'] ?? '';
            
            if (empty($userID)) {
                sendError('User ID is required', 400);
            }
            
            // Update user: reset failed_attempts to 0 and locked_until to NULL
            $stmt = $conn->prepare('UPDATE users SET failed_attempts = 0, locked_until = NULL WHERE userID = ?');
            $stmt->bind_param('s', $userID);
            
            if ($stmt->execute()) {
                if ($stmt->affected_rows > 0) {
                    sendResponse(['success' => true, 'message' => 'User account unlocked successfully']);
                } else {
                    sendError('User not found', 404);
                }
            } else {
                sendError('Failed to unlock user account', 500);
            }
        } catch (Exception $e) {
            sendError('Invalid token', 401);
        }
        exit;
    }
    
    // Create new user (default POST behavior)
    $data = getJsonInput();
    $name = isset($data['name']) ? trim($data['name']) : '';
    $email = isset($data['email']) ? trim($data['email']) : '';
    $password = isset($data['password']) ? $data['password'] : '';
    $learning_level = isset($data['learning_level']) ? trim($data['learning_level']) : null;
    $total_xp = isset($data['total_xp']) ? $data['total_xp'] : 0;
    $login_streak = isset($data['login_streak']) ? $data['login_streak'] : 0;
    $subscriptionTier = isset($data['subscriptionTier']) ? $data['subscriptionTier'] : 'free';
    $isActive = isset($data['isActive']) ? $data['isActive'] : 1;
    
    // Strict validation
    if (empty($name)) {
        sendError('Name is required', 400);
    }
    if (!validateName($name)) {
        sendError('Name must be 2-100 characters and contain only letters and spaces', 400);
    }
    
    if (empty($email)) {
        sendError('Email is required', 400);
    }
    if (!validateEmail($email)) {
        sendError('Please enter a valid email address (max 100 characters)', 400);
    }
    
    if (empty($password)) {
        sendError('Password is required', 400);
    }
    if (!validatePassword($password)) {
        sendError('Password must be 6-255 characters with at least one letter and one number', 400);
    }
    
    if (!validateNumber($total_xp, 0, 999999)) {
        sendError('Total XP must be a whole number between 0 and 999,999', 400);
    }
    
    if (!validateNumber($login_streak, 0, 9999)) {
        sendError('Login streak must be a whole number between 0 and 9,999', 400);
    }
    
    // Validate learning level (can be null)
    $validLevels = ['Beginner', 'Intermediate', 'Advanced'];
    if (!is_null($learning_level) && !in_array($learning_level, $validLevels)) {
        sendError('Invalid learning level', 400);
    }
    
    // Validate subscription tier
    $validTiers = ['free', 'premium', 'pro'];
    if (!in_array($subscriptionTier, $validTiers)) {
        sendError('Invalid subscription tier', 400);
    }
    
    // Check if email already exists
    $stmt = $conn->prepare('SELECT email FROM users WHERE email = ?');
    $stmt->bind_param('s', $email);
    $stmt->execute();
    $result = $stmt->get_result();
    
    if ($result->num_rows > 0) {
        sendError('Email already exists', 400);
    }
    
    // Generate custom User ID
    $customUserID = generateCustomUserID($conn);
    
    // Hash password
    $hashedPassword = password_hash($password, PASSWORD_BCRYPT);
    
    // Insert new user
    $stmt = $conn->prepare('INSERT INTO users (userID, name, email, password, learning_level, total_xp, login_streak, subscriptionTier, isActive, lastLogin, createdAt) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, NOW(), NOW())');
    $stmt->bind_param('sssssiiis', $customUserID, $name, $email, $hashedPassword, $learning_level, $total_xp, $login_streak, $subscriptionTier, $isActive);
    
    if ($stmt->execute()) {
        sendResponse([
            'message' => 'User created successfully',
            'userID' => $customUserID
        ], 201);
    } else {
        sendError('Failed to create user', 500);
    }
}

// PUT - Update user
elseif ($method === 'PUT') {
    $pathInfo = $_SERVER['PATH_INFO'] ?? '';
    $id = trim($pathInfo, '/');
    
    if (empty($id)) {
        sendError('User ID is required', 400);
    }
    
    $data = getJsonInput();
    $name = isset($data['name']) ? trim($data['name']) : '';
    $email = isset($data['email']) ? trim($data['email']) : '';
    $password = isset($data['password']) ? trim($data['password']) : '';
    $learning_level = isset($data['learning_level']) ? trim($data['learning_level']) : null;
    $total_xp = isset($data['total_xp']) ? $data['total_xp'] : 0;
    $login_streak = isset($data['login_streak']) ? $data['login_streak'] : 0;
    $subscriptionTier = isset($data['subscriptionTier']) ? $data['subscriptionTier'] : 'free';
    $isActive = $data['isActive'] ?? 1;
    
    // Strict validation
    if (empty($name)) {
        sendError('Name is required', 400);
    }
    if (!validateName($name)) {
        sendError('Name must be 2-100 characters and contain only letters and spaces', 400);
    }
    
    if (empty($email)) {
        sendError('Email is required', 400);
    }
    if (!validateEmail($email)) {
        sendError('Please enter a valid email address (max 100 characters)', 400);
    }
    
    // Password validation (only if provided)
    if (!empty($password) && !validatePassword($password)) {
        sendError('Password must be 6-255 characters with at least one letter and one number', 400);
    }
    
    if (!validateNumber($total_xp, 0, 999999)) {
        sendError('Total XP must be a whole number between 0 and 999,999', 400);
    }
    
    if (!validateNumber($login_streak, 0, 9999)) {
        sendError('Login streak must be a whole number between 0 and 9,999', 400);
    }
    
    // Validate learning level (can be null)
    $validLevels = ['Beginner', 'Intermediate', 'Advanced'];
    if (!is_null($learning_level) && !empty($learning_level) && !in_array($learning_level, $validLevels)) {
        sendError('Invalid learning level', 400);
    }
    
    // Validate subscription tier
    $validTiers = ['free', 'premium', 'pro'];
    if (!in_array($subscriptionTier, $validTiers)) {
        sendError('Invalid subscription tier', 400);
    }
    
    // Check if email exists for another user
    $stmt = $conn->prepare('SELECT userID FROM users WHERE email = ? AND userID != ?');
    $stmt->bind_param('ss', $email, $id);
    $stmt->execute();
    $result = $stmt->get_result();
    
    if ($result->num_rows > 0) {
        sendError('Email already exists', 400);
    }
    
    // Update user
    if (!empty($password)) {
        $hashedPassword = password_hash($password, PASSWORD_BCRYPT);
        $stmt = $conn->prepare('UPDATE users SET name = ?, email = ?, password = ?, learning_level = ?, total_xp = ?, login_streak = ?, subscriptionTier = ?, isActive = ?, lastLogin = NOW() WHERE userID = ?');
        $stmt->bind_param('ssssiisis', $name, $email, $hashedPassword, $learning_level, $total_xp, $login_streak, $subscriptionTier, $isActive, $id);
    } else {
        $stmt = $conn->prepare('UPDATE users SET name = ?, email = ?, learning_level = ?, total_xp = ?, login_streak = ?, subscriptionTier = ?, isActive = ?, lastLogin = NOW() WHERE userID = ?');
        $stmt->bind_param('sssiisis', $name, $email, $learning_level, $total_xp, $login_streak, $subscriptionTier, $isActive, $id);
    }
    
    if ($stmt->execute()) {
        if ($stmt->affected_rows === 0) {
            sendError('User not found', 404);
        }
        sendResponse(['message' => 'User updated successfully']);
    } else {
        sendError('Failed to update user', 500);
    }
}

// PATCH - Update user status
elseif ($method === 'PATCH') {
    $pathInfo = $_SERVER['PATH_INFO'] ?? '';
    
    // Check if it's a status update
    if (strpos($pathInfo, '/status') !== false) {
        $id = str_replace('/status', '', trim($pathInfo, '/'));
        
        $data = getJsonInput();
        $isActive = $data['isActive'] ?? null;
        
        if ($isActive === null) {
            sendError('isActive field is required');
        }
        
        $stmt = $conn->prepare('UPDATE users SET isActive = ?, lastLogin = NOW() WHERE userID = ?');
        $stmt->bind_param('is', $isActive, $id);
        
        if ($stmt->execute()) {
            if ($stmt->affected_rows === 0) {
                sendError('User not found', 404);
            }
            sendResponse(['message' => 'User status updated successfully']);
        } else {
            sendError('Failed to update user status', 500);
        }
    } else {
        sendError('Invalid endpoint', 400);
    }
}

// DELETE user
elseif ($method === 'DELETE') {
    $pathInfo = $_SERVER['PATH_INFO'] ?? '';
    $id = trim($pathInfo, '/');
    
    if (empty($id)) {
        sendError('User ID is required');
    }
    
    $stmt = $conn->prepare('DELETE FROM users WHERE userID = ?');
    $stmt->bind_param('s', $id);
    
    if ($stmt->execute()) {
        if ($stmt->affected_rows === 0) {
            sendError('User not found', 404);
        }
        sendResponse(['message' => 'User deleted successfully']);
    } else {
        sendError('Failed to delete user', 500);
    }
}

else {
    sendError('Method not allowed', 405);
}

$conn->close();
?>
