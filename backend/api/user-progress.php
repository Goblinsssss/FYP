<?php
require_once '../cors.php';  // Include centralized CORS handling
require_once '../config.php';
require_once '../jwt.php';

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
    error_log('user-progress.php: Authorization header missing');
    http_response_code(401);
    echo json_encode(['error' => 'Authorization header missing']);
    exit();
}

$token = str_replace('Bearer ', '', $authHeader);
error_log('user-progress.php: Token received (length: ' . strlen($token) . ')');

try {
    error_reporting(E_ALL);
    ini_set('display_errors', 0);
    ini_set('log_errors', 1);
    
    $decoded = verifyJWT($token, JWT_SECRET);
    error_log('user-progress.php: Token decoded: ' . ($decoded ? 'SUCCESS' : 'FAILED'));
    
    if (!$decoded) {
        error_log('user-progress.php: Invalid token - verification failed');
        http_response_code(401);
        echo json_encode(['error' => 'Invalid token', 'debug' => 'Token verification failed']);
        exit();
    }
    
    $userID = $decoded['id'] ?? null;
    error_log('user-progress.php: User ID from token: ' . ($userID ?? 'NULL'));
    
    if (!$userID) {
        error_log('user-progress.php: Missing user ID in token payload');
        http_response_code(401);
        echo json_encode(['error' => 'Invalid token: missing user ID', 'debug' => 'Token payload: ' . json_encode($decoded)]);
        exit();
    }
    
    $conn = getDBConnection();
    
    // Get user info
    $stmt = $conn->prepare('SELECT userID, name, email, learning_level, total_xp, login_streak, profile_pic FROM users WHERE userID = ?');
    if (!$stmt) {
        throw new Exception("Failed to prepare user query: " . $conn->error);
    }
    $stmt->bind_param('s', $userID);
    if (!$stmt->execute()) {
        throw new Exception("Failed to execute user query: " . $stmt->error);
    }
    $result = $stmt->get_result();
    $user = $result->fetch_assoc();
    $stmt->close();
    
    // Convert profile_pic BLOB to base64 if exists
    if ($user && $user['profile_pic']) {
        $user['profile_pic'] = 'data:image/jpeg;base64,' . base64_encode($user['profile_pic']);
    }
    
    // Get login streak
    $loginStreak = (int)($user['login_streak'] ?? 0);
    
    if (!$user) {
        http_response_code(404);
        echo json_encode(['error' => 'User not found']);
        exit();
    }
    
    // Get quiz attempts with quiz details
    $quizAttemptsSql = "SELECT 
        qa.attemptID,
        qa.quizID,
        qa.dateAttempted,
        qa.score,
        qa.timeTaken,
        q.title as quizTitle,
        q.difficultyLevel,
        c.categoryName
    FROM quizattempt qa
    JOIN quiz q ON qa.quizID = q.quizID
    LEFT JOIN category c ON q.categoryID = c.categoryID
    WHERE qa.userID = ?
    ORDER BY qa.dateAttempted DESC";
    
    $stmt = $conn->prepare($quizAttemptsSql);
    if (!$stmt) {
        throw new Exception("Failed to prepare quiz attempts query: " . $conn->error);
    }
    $stmt->bind_param('s', $userID);
    if (!$stmt->execute()) {
        throw new Exception("Failed to execute quiz attempts query: " . $stmt->error);
    }
    $result = $stmt->get_result();
    
    $quizAttempts = [];
    while ($row = $result->fetch_assoc()) {
        $attemptID = $row['attemptID'];
        
        // Get actual correct count from quizanswer table (excluding streak bonus)
        $correctCountSql = "SELECT COUNT(*) as correctCount 
                           FROM quizanswer 
                           WHERE attemptID = ? AND isCorrected = 1";
        $correctCountStmt = $conn->prepare($correctCountSql);
        $correctCountStmt->bind_param('s', $attemptID);
        $correctCountStmt->execute();
        $correctCountResult = $correctCountStmt->get_result();
        $correctCountRow = $correctCountResult->fetch_assoc();
        $correctCount = (int)($correctCountRow['correctCount'] ?? 0);
        $correctCountStmt->close();
        
        // Get total questions answered in this attempt
        $totalQuestionsSql = "SELECT COUNT(*) as totalQuestions 
                             FROM quizanswer 
                             WHERE attemptID = ?";
        $totalQuestionsStmt = $conn->prepare($totalQuestionsSql);
        $totalQuestionsStmt->bind_param('s', $attemptID);
        $totalQuestionsStmt->execute();
        $totalQuestionsResult = $totalQuestionsStmt->get_result();
        $totalQuestionsRow = $totalQuestionsResult->fetch_assoc();
        $totalQuestions = (int)($totalQuestionsRow['totalQuestions'] ?? 0);
        $totalQuestionsStmt->close();
        
        // For quizzes, always 10 questions are shown (randomized)
        $maxScore = 10;
        $percentage = $maxScore > 0 ? round(($correctCount / $maxScore) * 100, 2) : 0;
        
        // Score from DB includes streak bonus - show it but calculate percentage from correctCount
        $score = (int)($row['score'] ?? 0);
        
        $quizAttempts[] = [
            'attemptID' => $attemptID,
            'quizID' => $row['quizID'],
            'quizTitle' => $row['quizTitle'],
            'categoryName' => $row['categoryName'] ?? 'Uncategorized',
            'difficultyLevel' => $row['difficultyLevel'],
            'dateAttempted' => $row['dateAttempted'],
            'score' => $score, // Total score including bonus
            'correctCount' => $correctCount, // Actual correct answers
            'maxScore' => $maxScore,
            'percentage' => $percentage,
            'timeTaken' => (int)($row['timeTaken'] ?? 0)
        ];
    }
    $stmt->close();
    
    // Get exercise attempts with exercise details
    $exerciseAttemptsSql = "SELECT 
        ea.attemptID,
        ea.exerciseID,
        ea.attemptDate as dateAttempted,
        ea.score,
        ea.timeTaken,
        ge.title as exerciseTitle,
        ge.difficultyLevel,
        c.categoryName
    FROM exerciseattempt ea
    JOIN grammarexercise ge ON ea.exerciseID = ge.exerciseID
    LEFT JOIN category c ON ge.categoryID = c.categoryID
    WHERE ea.userID = ?
    ORDER BY ea.attemptDate DESC";
    
    $stmt = $conn->prepare($exerciseAttemptsSql);
    if (!$stmt) {
        throw new Exception("Failed to prepare exercise attempts query: " . $conn->error);
    }
    $stmt->bind_param('s', $userID);
    if (!$stmt->execute()) {
        throw new Exception("Failed to execute exercise attempts query: " . $stmt->error);
    }
    $result = $stmt->get_result();
    
    $exerciseAttempts = [];
    while ($row = $result->fetch_assoc()) {
        $attemptID = $row['attemptID'];
        $score = (int)($row['score'] ?? 0); // score is number of correct answers
        
        // Get total questions in this exercise attempt (count from exerciseanswer)
        $maxScoreSql = "SELECT COUNT(*) as totalQuestions 
                       FROM exerciseanswer 
                       WHERE attemptID = ?";
        $maxScoreStmt = $conn->prepare($maxScoreSql);
        $maxScoreStmt->bind_param('s', $attemptID);
        $maxScoreStmt->execute();
        $maxScoreResult = $maxScoreStmt->get_result();
        $maxScoreRow = $maxScoreResult->fetch_assoc();
        $maxScore = (int)($maxScoreRow['totalQuestions'] ?? 0);
        $maxScoreStmt->close();
        
        $percentage = $maxScore > 0 ? round(($score / $maxScore) * 100, 2) : 0;
        
        $exerciseAttempts[] = [
            'attemptID' => $attemptID,
            'exerciseID' => $row['exerciseID'],
            'exerciseTitle' => $row['exerciseTitle'],
            'categoryName' => $row['categoryName'] ?? 'Uncategorized',
            'difficultyLevel' => $row['difficultyLevel'],
            'dateAttempted' => $row['dateAttempted'],
            'score' => $score,
            'maxScore' => $maxScore,
            'percentage' => $percentage,
            'timeTaken' => (int)($row['timeTaken'] ?? 0)
        ];
    }
    $stmt->close();
    
    // Combine all attempts for overall statistics
    $allAttempts = array_merge($quizAttempts, $exerciseAttempts);
    
    // Calculate grammar proficiency score (average percentage of all attempts)
    $proficiencyScore = 0;
    if (count($allAttempts) > 0) {
        $totalPercentage = array_sum(array_column($allAttempts, 'percentage'));
        $proficiencyScore = round($totalPercentage / count($allAttempts), 2);
    }
    
    // Calculate performance trends (group by date)
    $performanceTrend = [];
    $monthlyData = [];
    
    foreach ($allAttempts as $attempt) {
        $date = date('Y-m-d', strtotime($attempt['dateAttempted']));
        if (!isset($performanceTrend[$date])) {
            $performanceTrend[$date] = [];
        }
        $performanceTrend[$date][] = $attempt['percentage'];
    }
    
    // Calculate daily averages
    $dailyTrend = [];
    foreach ($performanceTrend as $date => $scores) {
        $dailyTrend[] = [
            'date' => $date,
            'score' => round(array_sum($scores) / count($scores), 2),
            'attempts' => count($scores)
        ];
    }
    
    // Sort by date
    usort($dailyTrend, function($a, $b) {
        return strtotime($a['date']) - strtotime($b['date']);
    });
    
    // Group by month for monthly trends
    foreach ($allAttempts as $attempt) {
        $month = date('Y-m', strtotime($attempt['dateAttempted']));
        if (!isset($monthlyData[$month])) {
            $monthlyData[$month] = [];
        }
        $monthlyData[$month][] = $attempt['percentage'];
    }
    
    $monthlyTrend = [];
    foreach ($monthlyData as $month => $scores) {
        $monthlyTrend[] = [
            'month' => $month,
            'score' => round(array_sum($scores) / count($scores), 2),
            'attempts' => count($scores)
        ];
    }
    
    usort($monthlyTrend, function($a, $b) {
        return strcmp($a['month'], $b['month']);
    });
    
    // Calculate topic trends (by category) - combine quiz and exercise
    $topicTrends = [];
    $categoryStats = []; // Track unique quizzes/exercises completed per category
    
    // Count unique quizzes and exercises attempted per category
    foreach ($quizAttempts as $attempt) {
        $category = $attempt['categoryName'];
        if (!isset($categoryStats[$category])) {
            $categoryStats[$category] = [
                'category' => $category,
                'completedQuizzes' => [],
                'completedExercises' => [],
                'totalScore' => 0,
                'attempts' => 0
            ];
        }
        // Track unique quiz IDs
        if (!in_array($attempt['quizID'], $categoryStats[$category]['completedQuizzes'])) {
            $categoryStats[$category]['completedQuizzes'][] = $attempt['quizID'];
        }
        $categoryStats[$category]['totalScore'] += $attempt['percentage'];
        $categoryStats[$category]['attempts']++;
    }
    
    foreach ($exerciseAttempts as $attempt) {
        $category = $attempt['categoryName'];
        if (!isset($categoryStats[$category])) {
            $categoryStats[$category] = [
                'category' => $category,
                'completedQuizzes' => [],
                'completedExercises' => [],
                'totalScore' => 0,
                'attempts' => 0
            ];
        }
        // Track unique exercise IDs
        if (!in_array($attempt['exerciseID'], $categoryStats[$category]['completedExercises'])) {
            $categoryStats[$category]['completedExercises'][] = $attempt['exerciseID'];
        }
        $categoryStats[$category]['totalScore'] += $attempt['percentage'];
        $categoryStats[$category]['attempts']++;
    }
    
    // Get total available quizzes and exercises per category
    foreach ($categoryStats as $category => $stats) {
        // Get total quizzes in this category (not archived)
        $totalQuizzesSql = "SELECT COUNT(DISTINCT quizID) as total 
                           FROM quiz q
                           LEFT JOIN category c ON q.categoryID = c.categoryID
                           WHERE c.categoryName = ? AND q.isArchive = 0";
        $stmt = $conn->prepare($totalQuizzesSql);
        $stmt->bind_param('s', $category);
        $stmt->execute();
        $result = $stmt->get_result();
        $totalQuizzesRow = $result->fetch_assoc();
        $totalQuizzes = (int)($totalQuizzesRow['total'] ?? 0);
        $stmt->close();
        
        // Get total exercises in this category (not archived)
        $totalExercisesSql = "SELECT COUNT(DISTINCT exerciseID) as total 
                             FROM grammarexercise ge
                             LEFT JOIN category c ON ge.categoryID = c.categoryID
                             WHERE c.categoryName = ? AND ge.isArchive = 0";
        $stmt = $conn->prepare($totalExercisesSql);
        $stmt->bind_param('s', $category);
        $stmt->execute();
        $result = $stmt->get_result();
        $totalExercisesRow = $result->fetch_assoc();
        $totalExercises = (int)($totalExercisesRow['total'] ?? 0);
        $stmt->close();
        
        $totalAvailable = $totalQuizzes + $totalExercises;
        $completed = count($stats['completedQuizzes']) + count($stats['completedExercises']);
        $averageScore = $stats['attempts'] > 0 ? round($stats['totalScore'] / $stats['attempts'], 2) : 0;
        
        $topicTrends[] = [
            'category' => $category,
            'completed' => $completed,
            'totalAvailable' => $totalAvailable,
            'averageScore' => $averageScore,
            'completionPercentage' => $totalAvailable > 0 ? round(($completed / $totalAvailable) * 100, 2) : 0
        ];
    }
    
    // Sort by completion percentage descending
    usort($topicTrends, function($a, $b) {
        return $b['completionPercentage'] - $a['completionPercentage'];
    });
    
    // Calculate quiz correctness trend
    $quizCorrectness = [];
    foreach ($quizAttempts as $attempt) {
        $date = date('Y-m-d', strtotime($attempt['dateAttempted']));
        if (!isset($quizCorrectness[$date])) {
            $quizCorrectness[$date] = ['totalCorrect' => 0, 'totalQuestions' => 0];
        }
        // Add correct answers and total questions for this attempt
        $quizCorrectness[$date]['totalCorrect'] += $attempt['score']; // score is correct answers
        $quizCorrectness[$date]['totalQuestions'] += 10; // 10 questions per quiz
    }
    
    $quizCorrectnessTrend = [];
    foreach ($quizCorrectness as $date => $data) {
        $correctness = $data['totalQuestions'] > 0 ? round(($data['totalCorrect'] / $data['totalQuestions']) * 100, 2) : 0;
        $quizCorrectnessTrend[] = [
            'date' => $date,
            'correctness' => $correctness
        ];
    }
    
    usort($quizCorrectnessTrend, function($a, $b) {
        return strtotime($a['date']) - strtotime($b['date']);
    });
    
    // Calculate exercise correctness trend
    $exerciseCorrectness = [];
    foreach ($exerciseAttempts as $attempt) {
        $date = date('Y-m-d', strtotime($attempt['dateAttempted']));
        if (!isset($exerciseCorrectness[$date])) {
            $exerciseCorrectness[$date] = ['totalCorrect' => 0, 'totalQuestions' => 0];
        }
        // Add correct answers and total questions for this attempt
        $exerciseCorrectness[$date]['totalCorrect'] += $attempt['score']; // score is correct answers
        $exerciseCorrectness[$date]['totalQuestions'] += $attempt['maxScore']; // maxScore is total questions
    }
    
    $exerciseCorrectnessTrend = [];
    foreach ($exerciseCorrectness as $date => $data) {
        $correctness = $data['totalQuestions'] > 0 ? round(($data['totalCorrect'] / $data['totalQuestions']) * 100, 2) : 0;
        $exerciseCorrectnessTrend[] = [
            'date' => $date,
            'correctness' => $correctness
        ];
    }
    
    usort($exerciseCorrectnessTrend, function($a, $b) {
        return strtotime($a['date']) - strtotime($b['date']);
    });
    
    // Calculate total scores and percentages for quick stats
    $totalQuizScore = array_sum(array_column($quizAttempts, 'score'));
    $totalExerciseScore = array_sum(array_column($exerciseAttempts, 'score'));
    
    // Calculate total correct answers for quizzes (from quizanswer table)
    $totalQuizCorrectSql = "SELECT COUNT(*) as totalCorrect 
                           FROM quizanswer qa
                           JOIN quizattempt qat ON qa.attemptID = qat.attemptID
                           WHERE qat.userID = ? AND qa.isCorrected = 1";
    $stmt = $conn->prepare($totalQuizCorrectSql);
    $stmt->bind_param('s', $userID);
    $stmt->execute();
    $result = $stmt->get_result();
    $quizCorrectRow = $result->fetch_assoc();
    $totalQuizCorrect = (int)($quizCorrectRow['totalCorrect'] ?? 0);
    $totalQuizQuestions = count($quizAttempts) * 10; // Each quiz has 10 questions
    $quizPercentage = $totalQuizQuestions > 0 ? round(($totalQuizCorrect / $totalQuizQuestions) * 100, 2) : 0;
    $stmt->close();
    
    // Calculate total correct answers for exercises (from exerciseanswer table)
    $totalExerciseCorrectSql = "SELECT COUNT(*) as totalCorrect 
                               FROM exerciseanswer ea
                               JOIN exerciseattempt eat ON ea.attemptID = eat.attemptID
                               WHERE eat.userID = ? AND ea.isCorrected = 1";
    $stmt = $conn->prepare($totalExerciseCorrectSql);
    $stmt->bind_param('s', $userID);
    $stmt->execute();
    $result = $stmt->get_result();
    $exerciseCorrectRow = $result->fetch_assoc();
    $totalExerciseCorrect = (int)($exerciseCorrectRow['totalCorrect'] ?? 0);
    
    // Get total questions attempted for exercises
    $totalExerciseQuestionsSql = "SELECT COUNT(*) as totalQuestions 
                                 FROM exerciseanswer ea
                                 JOIN exerciseattempt eat ON ea.attemptID = eat.attemptID
                                 WHERE eat.userID = ?";
    $stmt = $conn->prepare($totalExerciseQuestionsSql);
    $stmt->bind_param('s', $userID);
    $stmt->execute();
    $result = $stmt->get_result();
    $exerciseQuestionsRow = $result->fetch_assoc();
    $totalExerciseQuestions = (int)($exerciseQuestionsRow['totalQuestions'] ?? 0);
    $exercisePercentage = $totalExerciseQuestions > 0 ? round(($totalExerciseCorrect / $totalExerciseQuestions) * 100, 2) : 0;
    $stmt->close();
    
    // Prepare response
    $response = [
        'success' => true,
        'user' => array_merge($user, ['login_streak' => $loginStreak]),
        'loginStreak' => $loginStreak,
        'proficiencyScore' => $proficiencyScore,
        'quizAttempts' => $quizAttempts,
        'exerciseAttempts' => $exerciseAttempts,
        'totalAttempts' => count($allAttempts),
        'dailyTrend' => $dailyTrend,
        'monthlyTrend' => $monthlyTrend,
        'topicTrends' => array_values($topicTrends),
        'quizCorrectnessTrend' => $quizCorrectnessTrend,
        'exerciseCorrectnessTrend' => $exerciseCorrectnessTrend,
        'hasData' => count($allAttempts) > 0,
        // Quick stats data
        'quizStats' => [
            'totalAttempts' => count($quizAttempts),
            'totalScore' => $totalQuizScore,
            'totalCorrect' => $totalQuizCorrect,
            'percentage' => $quizPercentage
        ],
        'exerciseStats' => [
            'totalAttempts' => count($exerciseAttempts),
            'totalScore' => $totalExerciseScore,
            'totalCorrect' => $totalExerciseCorrect,
            'percentage' => $exercisePercentage
        ]
    ];
    
    echo json_encode($response);
    
} catch (Exception $e) {
    error_log('User Progress API Error: ' . $e->getMessage());
    error_log('Stack trace: ' . $e->getTraceAsString());
    http_response_code(500);
    echo json_encode(['error' => $e->getMessage(), 'trace' => $e->getTraceAsString()]);
}

if (isset($conn)) {
    $conn->close();
}
?>

