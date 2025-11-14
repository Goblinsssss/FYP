<?php
header('Content-Type: application/json');
header('Access-Control-Allow-Origin: http://localhost:5173');
header('Access-Control-Allow-Credentials: true');
header('Access-Control-Allow-Methods: POST, OPTIONS');
header('Access-Control-Allow-Headers: Content-Type, Authorization');

if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
    http_response_code(200);
    exit();
}

require_once '../config.php';
require_once '../jwt.php';

// Get Authorization header
$authHeader = null;
$userID = null;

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

if ($authHeader) {
    $token = str_replace('Bearer ', '', $authHeader);
    try {
        $decoded = verifyJWT($token, JWT_SECRET);
        if ($decoded && isset($decoded['id'])) {
            $userID = $decoded['id'];
        }
    } catch (Exception $e) {
        http_response_code(401);
        echo json_encode([
            'success' => false,
            'error' => 'Unauthorized: Invalid token'
        ]);
        exit();
    }
}

if (!$userID) {
    http_response_code(401);
    echo json_encode([
        'success' => false,
        'error' => 'Unauthorized: Please log in to submit feedback'
    ]);
    exit();
}

if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    http_response_code(405);
    echo json_encode([
        'success' => false,
        'error' => 'Method not allowed'
    ]);
    exit();
}

$data = json_decode(file_get_contents("php://input"), true);

// Strict validation
// Subject validation (required)
if (!isset($data['subject']) || empty(trim($data['subject']))) {
    http_response_code(400);
    echo json_encode([
        'success' => false,
        'error' => 'Subject is required'
    ]);
    exit();
}

$subject = trim($data['subject']);

if (strlen($subject) < 3) {
    http_response_code(400);
    echo json_encode([
        'success' => false,
        'error' => 'Subject must be at least 3 characters long'
    ]);
    exit();
}

if (strlen($subject) > 150) {
    http_response_code(400);
    echo json_encode([
        'success' => false,
        'error' => 'Subject must not exceed 150 characters'
    ]);
    exit();
}

// Category validation (required)
if (!isset($data['category']) || empty(trim($data['category']))) {
    http_response_code(400);
    echo json_encode([
        'success' => false,
        'error' => 'Category is required'
    ]);
    exit();
}

$category = trim($data['category']);

if (!in_array($category, ['Bug Report', 'Feature Request', 'Improvement', 'General'])) {
    http_response_code(400);
    echo json_encode([
        'success' => false,
        'error' => 'Invalid category selected'
    ]);
    exit();
}

// Message validation (required)
if (!isset($data['message']) || empty(trim($data['message']))) {
    http_response_code(400);
    echo json_encode([
        'success' => false,
        'error' => 'Message is required'
    ]);
    exit();
}

$message = trim($data['message']);

// Validate message length
if (strlen($message) < 10) {
    http_response_code(400);
    echo json_encode([
        'success' => false,
        'error' => 'Message must be at least 10 characters long'
    ]);
    exit();
}

if (strlen($message) > 2000) {
    http_response_code(400);
    echo json_encode([
        'success' => false,
        'error' => 'Message must not exceed 2000 characters'
    ]);
    exit();
}

// Sanitize inputs (prevent XSS)
$message = htmlspecialchars($message, ENT_QUOTES, 'UTF-8');
$subject = htmlspecialchars($subject, ENT_QUOTES, 'UTF-8');
$category = htmlspecialchars($category, ENT_QUOTES, 'UTF-8');

$conn = getDBConnection();

if (!$conn) {
    http_response_code(500);
    echo json_encode([
        'success' => false,
        'error' => 'Database connection failed'
    ]);
    exit();
}

try {
    // Generate feedbackID (format: F2501AA0001)
    $idStmt = $conn->query("SELECT feedbackID FROM feedback ORDER BY feedbackID DESC LIMIT 1");
    $lastID = 'F2501AA0000';
    if ($idStmt && $idStmt->num_rows > 0) {
        $row = $idStmt->fetch_assoc();
        if ($row && isset($row['feedbackID'])) {
            $lastID = $row['feedbackID'];
        }
    }
    // Extract number from F2501AA0001 format (last 4 digits)
    $number = intval(substr($lastID, -4)) + 1;
    $newFeedbackID = 'F2501AA' . str_pad($number, 4, '0', STR_PAD_LEFT);

    // Insert feedback
    $stmt = $conn->prepare("INSERT INTO feedback (feedbackID, userID, message, submittedDate, status) VALUES (?, ?, ?, NOW(), 'Pending')");
    if (!$stmt) {
        error_log("Submit feedback: Failed to prepare statement: " . $conn->error);
        http_response_code(500);
        echo json_encode([
            'success' => false,
            'error' => 'Failed to submit feedback. Please try again later.'
        ]);
        exit();
    }
    
    $stmt->bind_param("sss", $newFeedbackID, $userID, $message);
    
    if (!$stmt->execute()) {
        error_log("Submit feedback: Failed to insert: " . $stmt->error);
        $stmt->close();
        http_response_code(500);
        echo json_encode([
            'success' => false,
            'error' => 'Failed to submit feedback. Please try again later.'
        ]);
        exit();
    }
    
    $stmt->close();
    
    echo json_encode([
        'success' => true,
        'message' => 'Your feedback has been submitted successfully',
        'feedbackID' => $newFeedbackID
    ]);
    
} catch (Exception $e) {
    error_log("Submit feedback: Exception: " . $e->getMessage());
    http_response_code(500);
    echo json_encode([
        'success' => false,
        'error' => 'An error occurred while submitting your feedback. Please try again later.'
    ]);
}

$conn->close();
?>

