<?php
header('Access-Control-Allow-Origin: http://localhost:5173');
header('Access-Control-Allow-Credentials: true');
header('Content-Type: text/plain');

require_once '../config.php';
$conn = getDBConnection();

echo "=== QUIZ DATABASE CHECK ===\n\n";

$quizID = 'QUIZAA00001';

// Check quiz
echo "1. Checking quiz '$quizID':\n";
$sql = "SELECT * FROM quiz WHERE quizID = ?";
$stmt = $conn->prepare($sql);
$stmt->bind_param("s", $quizID);
$stmt->execute();
$result = $stmt->get_result();
$quiz = $result->fetch_assoc();

if ($quiz) {
    echo "   ✅ Quiz found: " . $quiz['title'] . "\n";
    echo "   Total Questions in DB: " . $quiz['totalQuestions'] . "\n\n";
} else {
    echo "   ❌ Quiz NOT found!\n\n";
    exit;
}

// Check questions
echo "2. Checking questions for quiz '$quizID':\n";
$sql = "SELECT COUNT(*) as count FROM quizquestion WHERE quizID = ?";
$stmt = $conn->prepare($sql);
$stmt->bind_param("s", $quizID);
$stmt->execute();
$result = $stmt->get_result();
$count = $result->fetch_assoc()['count'];

echo "   Found $count questions in quizquestion table\n\n";

if ($count > 0) {
    echo "3. Sample question IDs:\n";
    $sql = "SELECT quizQuestionID FROM quizquestion WHERE quizID = ? LIMIT 5";
    $stmt = $conn->prepare($sql);
    $stmt->bind_param("s", $quizID);
    $stmt->execute();
    $result = $stmt->get_result();
    
    while ($row = $result->fetch_assoc()) {
        echo "   - " . $row['quizQuestionID'] . "\n";
        
        // Check options for this question
        $sql2 = "SELECT COUNT(*) as count FROM quizoptions WHERE questionID = ?";
        $stmt2 = $conn->prepare($sql2);
        $stmt2->bind_param("s", $row['quizQuestionID']);
        $stmt2->execute();
        $result2 = $stmt2->get_result();
        $optCount = $result2->fetch_assoc()['count'];
        echo "     (has $optCount options)\n";
    }
} else {
    echo "   ⚠️ NO QUESTIONS FOUND! You need to add questions to this quiz.\n";
}

echo "\n=== CHECK COMPLETE ===\n";

