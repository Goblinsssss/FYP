<?php
// Separate simple profile endpoint for debugging
header('Access-Control-Allow-Origin: http://localhost:5173');
header('Access-Control-Allow-Methods: GET, OPTIONS');
header('Access-Control-Allow-Headers: Content-Type, Authorization');
header('Access-Control-Allow-Credentials: true');
header('Content-Type: application/json');

if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
    http_response_code(200);
    exit();
}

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

// Include dependencies
require_once '../config.php';
require_once '../jwt.php';

try {
    $decoded = verifyJWT($token, JWT_SECRET);
    
    if (!$decoded) {
        http_response_code(401);
        echo json_encode(['error' => 'Invalid token']);
        exit();
    }
    
    $userId = $decoded['id'] ?? null;
    $role = $decoded['role'] ?? 'user';
    
    if (!$userId) {
        http_response_code(401);
        echo json_encode(['error' => 'Invalid token: missing user ID']);
        exit();
    }
    
    $conn = getDBConnection();
    
    // Check if admin or regular user
    if ($role === 'admin' || $role === 'super_admin') {
        $stmt = $conn->prepare('SELECT adminID as id, email FROM admin WHERE adminID = ?');
        $stmt->bind_param('s', $userId);
        $stmt->execute();
        $result = $stmt->get_result();
        
        if ($result->num_rows === 0) {
            http_response_code(404);
            echo json_encode(['error' => 'Admin not found']);
            exit();
        }
        
        $user = $result->fetch_assoc();
        echo json_encode(['success' => true, 'user' => ['email' => $user['email']]]);
    } else {
        $stmt = $conn->prepare('SELECT userID, name as username, email, createdAt FROM users WHERE userID = ?');
        $stmt->bind_param('s', $userId);
        $stmt->execute();
        $result = $stmt->get_result();
        
        if ($result->num_rows === 0) {
            http_response_code(404);
            echo json_encode(['error' => 'User not found']);
            exit();
        }
        
        $user = $result->fetch_assoc();
        echo json_encode(['success' => true, 'user' => $user]);
    }
    
    $conn->close();
    
} catch (Exception $e) {
    http_response_code(401);
    echo json_encode(['error' => 'Token verification failed: ' . $e->getMessage()]);
}
?>
