<?php
header('Content-Type: application/json');
header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Methods: GET, POST, OPTIONS');
header('Access-Control-Allow-Headers: Content-Type, Authorization');

if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
    http_response_code(200);
    exit();
}

require_once '../config.php';
require_once '../jwt.php';

// Get JWT token
$headers = getallheaders();
$authHeader = $headers['Authorization'] ?? $headers['authorization'] ?? '';
$token = str_replace('Bearer ', '', $authHeader);

if (empty($token)) {
    echo json_encode([
        'success' => false,
        'message' => 'No token provided'
    ]);
    exit;
}

try {
    $decoded = verifyJWT($token, JWT_SECRET);
    
    // Get admin info from database
    $stmt = $conn->prepare("SELECT adminID, name, email, role, createdAt, lastLogin FROM admin WHERE adminID = ?");
    $stmt->bind_param('s', $decoded['id']);
    $stmt->execute();
    $result = $stmt->get_result();
    
    if ($result->num_rows > 0) {
        $admin = $result->fetch_assoc();
        
        echo json_encode([
            'success' => true,
            'message' => 'Admin role check',
            'jwt_role' => $decoded['role'] ?? 'not set in JWT',
            'db_role' => $admin['role'] ?? 'not set in DB',
            'admin_info' => [
                'id' => $admin['adminID'],
                'name' => $admin['name'],
                'email' => $admin['email'],
                'role' => $admin['role'],
                'created' => $admin['createdAt'],
                'lastLogin' => $admin['lastLogin']
            ]
        ]);
    } else {
        echo json_encode([
            'success' => false,
            'message' => 'Admin not found in database',
            'jwt_id' => $decoded['id']
        ]);
    }
    
    $stmt->close();
} catch (Exception $e) {
    echo json_encode([
        'success' => false,
        'message' => 'Invalid token: ' . $e->getMessage()
    ]);
}

$conn->close();
?>
