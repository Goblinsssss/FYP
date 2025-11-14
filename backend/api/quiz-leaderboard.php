<?php
header('Content-Type: application/json');
header('Access-Control-Allow-Origin: http://localhost:5173');
header('Access-Control-Allow-Credentials: true');
header('Access-Control-Allow-Methods: GET, OPTIONS');
header('Access-Control-Allow-Headers: Content-Type, Authorization');

if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
    http_response_code(200);
    exit();
}

require_once '../config.php';
$conn = getDBConnection();

// Get quiz ID from query parameter
$quizID = isset($_GET['quizID']) ? trim($_GET['quizID']) : '';

if (empty($quizID)) {
    echo json_encode(['error' => 'Missing quizID parameter']);
    exit;
}

try {
    // Get top 10 unique users by their BEST score for this quiz
    $sql = "SELECT 
                u.userID,
                u.name,
                u.email,
                MAX(qa.score) as bestScore,
                MAX(qa.dateAttempted) as lastAttempted
            FROM quizattempt qa
            JOIN users u ON qa.userID = u.userID
            WHERE qa.quizID = ?
            GROUP BY u.userID, u.name, u.email
            ORDER BY bestScore DESC, lastAttempted ASC
            LIMIT 10";
    
    $stmt = $conn->prepare($sql);
    $stmt->bind_param("s", $quizID);
    $stmt->execute();
    $result = $stmt->get_result();
    
    $leaderboard = [];
    $rank = 1;
    while ($row = $result->fetch_assoc()) {
        $leaderboard[] = [
            'rank' => $rank++,
            'userID' => $row['userID'],
            'username' => null,
            'name' => $row['name'],
            'score' => (int)$row['bestScore'],
            'lastAttempted' => $row['lastAttempted']
        ];
    }
    
    $stmt->close();
    echo json_encode($leaderboard);
    
} catch (Exception $e) {
    http_response_code(500);
    echo json_encode(['error' => $e->getMessage()]);
}

$conn->close();
?>

