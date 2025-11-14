<?php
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

header('Content-Type: application/json');

require_once '../config.php';

$method = $_SERVER['REQUEST_METHOD'];

// Handle preflight requests
if ($method === 'OPTIONS') {
    http_response_code(200);
    exit();
}

// Get all feedback with user details
function getAllFeedback($conn) {
    $sql = "SELECT f.*, u.name as userName, u.email as userEmail 
            FROM feedback f
            LEFT JOIN users u ON f.userID = u.userID
            ORDER BY f.submittedDate DESC";
    
    $result = $conn->query($sql);
    
    if (!$result) {
        http_response_code(500);
        echo json_encode(['error' => 'Query failed: ' . $conn->error]);
        return;
    }
    
    $feedbacks = [];
    while ($row = $result->fetch_assoc()) {
        $feedbacks[] = $row;
    }
    
    http_response_code(200);
    echo json_encode($feedbacks);
}

// Get single feedback by ID
function getSingleFeedback($conn, $feedbackID) {
    $stmt = $conn->prepare("SELECT f.*, u.name as userName, u.email as userEmail,
                            a.email as adminEmail
                            FROM feedback f
                            LEFT JOIN users u ON f.userID = u.userID
                            LEFT JOIN admin a ON f.adminID = a.adminID
                            WHERE f.feedbackID = ?");
    
    if (!$stmt) {
        http_response_code(500);
        echo json_encode(['error' => 'Prepare failed: ' . $conn->error]);
        return;
    }
    
    $stmt->bind_param("s", $feedbackID);
    $stmt->execute();
    $result = $stmt->get_result();
    
    if ($result->num_rows === 0) {
        http_response_code(404);
        echo json_encode(['error' => 'Feedback not found']);
        return;
    }
    
    $feedback = $result->fetch_assoc();
    echo json_encode($feedback);
    
    $stmt->close();
}

// Update feedback status and reply
function updateFeedback($conn, $feedbackID, $data) {
    // Validate required fields
    if (!isset($data['status'])) {
        http_response_code(400);
        echo json_encode(['error' => 'Status is required']);
        return;
    }

    // Validate status
    $validStatuses = ['Pending', 'Replied', 'Cancelled'];
    if (!in_array($data['status'], $validStatuses)) {
        http_response_code(400);
        echo json_encode(['error' => 'Invalid status. Must be: Pending, Replied, or Cancelled']);
        return;
    }

    // Check if feedback exists
    $checkStmt = $conn->prepare("SELECT feedbackID FROM feedback WHERE feedbackID = ?");
    $checkStmt->bind_param("s", $feedbackID);
    $checkStmt->execute();
    $checkResult = $checkStmt->get_result();
    
    if ($checkResult->num_rows === 0) {
        http_response_code(404);
        echo json_encode(['error' => 'Feedback not found']);
        $checkStmt->close();
        return;
    }
    $checkStmt->close();

    // Prepare update query
    $adminReply = isset($data['adminReply']) ? $data['adminReply'] : null;
    $adminID = isset($data['adminID']) ? $data['adminID'] : null;
    $replyDate = ($data['status'] === 'Replied' && !empty($adminReply)) ? date('Y-m-d H:i:s') : null;

    $stmt = $conn->prepare("UPDATE feedback 
                           SET status = ?, 
                               adminReply = ?,
                               adminID = ?,
                               replyDate = ?
                           WHERE feedbackID = ?");
    
    if (!$stmt) {
        http_response_code(500);
        echo json_encode(['error' => 'Prepare failed: ' . $conn->error]);
        return;
    }

    $stmt->bind_param("sssss", 
        $data['status'],
        $adminReply,
        $adminID,
        $replyDate,
        $feedbackID
    );

    if ($stmt->execute()) {
        // Fetch updated feedback
        $stmt->close();
        $fetchStmt = $conn->prepare("SELECT f.*, u.name as userName, u.email as userEmail 
                                     FROM feedback f
                                     LEFT JOIN users u ON f.userID = u.userID
                                     WHERE f.feedbackID = ?");
        $fetchStmt->bind_param("s", $feedbackID);
        $fetchStmt->execute();
        $result = $fetchStmt->get_result();
        $feedback = $result->fetch_assoc();
        $fetchStmt->close();

        http_response_code(200);
        echo json_encode([
            'message' => 'Feedback updated successfully',
            'feedback' => $feedback
        ]);
    } else {
        http_response_code(500);
        echo json_encode(['error' => 'Failed to update feedback: ' . $stmt->error]);
    }

    $stmt->close();
}

// Delete feedback
function deleteFeedback($conn, $feedbackID) {
    // Check if feedback exists
    $checkStmt = $conn->prepare("SELECT feedbackID FROM feedback WHERE feedbackID = ?");
    $checkStmt->bind_param("s", $feedbackID);
    $checkStmt->execute();
    $checkResult = $checkStmt->get_result();
    
    if ($checkResult->num_rows === 0) {
        http_response_code(404);
        echo json_encode(['error' => 'Feedback not found']);
        $checkStmt->close();
        return;
    }
    $checkStmt->close();

    // Delete the feedback
    $stmt = $conn->prepare("DELETE FROM feedback WHERE feedbackID = ?");
    
    if (!$stmt) {
        http_response_code(500);
        echo json_encode(['error' => 'Prepare failed: ' . $conn->error]);
        return;
    }

    $stmt->bind_param("s", $feedbackID);

    if ($stmt->execute()) {
        http_response_code(200);
        echo json_encode(['message' => 'Feedback deleted successfully']);
    } else {
        http_response_code(500);
        echo json_encode(['error' => 'Failed to delete feedback: ' . $stmt->error]);
    }

    $stmt->close();
}

// Route handling
$conn = getDBConnection();

try {
    switch ($method) {
        case 'GET':
            if (isset($_GET['id'])) {
                getSingleFeedback($conn, $_GET['id']);
            } else {
                getAllFeedback($conn);
            }
            break;

        case 'PUT':
            $data = getJsonInput();
            $feedbackID = $_GET['id'] ?? null;
            
            if (!$feedbackID) {
                http_response_code(400);
                echo json_encode(['error' => 'Feedback ID is required']);
                break;
            }
            
            updateFeedback($conn, $feedbackID, $data);
            break;

        case 'DELETE':
            $feedbackID = $_GET['id'] ?? null;
            
            if (!$feedbackID) {
                http_response_code(400);
                echo json_encode(['error' => 'Feedback ID is required']);
                break;
            }
            
            deleteFeedback($conn, $feedbackID);
            break;

        default:
            http_response_code(405);
            echo json_encode(['error' => 'Method not allowed']);
            break;
    }
} catch (Exception $e) {
    http_response_code(500);
    echo json_encode(['error' => 'Server error: ' . $e->getMessage()]);
} finally {
    $conn->close();
}
?>
