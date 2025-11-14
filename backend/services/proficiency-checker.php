<?php
/**
 * Proficiency Level Checker Service
 * Checks user progress and updates learning level based on XP and quiz completion
 * 
 * Progression Rules:
 * Beginner → Intermediate: 3000 XP + all Beginner quizzes passed (≥70%)
 * Intermediate → Advanced: 7500 XP + all Intermediate quizzes passed (≥70%)
 */

require_once '../config.php';

/**
 * Check and update user proficiency level
 * @param mysqli $conn Database connection
 * @param string $userID User ID to check proficiency for
 * @return array|null Array with oldLevel and newLevel, or null if no change
 */
function checkAndUpdateProficiency($conn, $userID) {
    // Get current user level and XP
    $stmt = $conn->prepare("SELECT learning_level, total_xp FROM users WHERE userID = ?");
    if (!$stmt) {
        error_log("Proficiency checker: Failed to prepare user query: " . $conn->error);
        return null;
    }
    
    $stmt->bind_param("s", $userID);
    $stmt->execute();
    $result = $stmt->get_result();
    $user = $result->fetch_assoc();
    $stmt->close();
    
    if (!$user) {
        error_log("Proficiency checker: User not found: " . $userID);
        return null;
    }
    
    $currentLevel = $user['learning_level'] ?? 'Beginner';
    $totalXP = (int)($user['total_xp'] ?? 0);
    
    $newLevel = null;
    
    // Check progression from Beginner to Intermediate
    if ($currentLevel === 'Beginner') {
        error_log("Proficiency checker: Checking Beginner -> Intermediate for user {$userID}, current XP: {$totalXP}");
        // Need 3000 XP
        if ($totalXP >= 3000) {
            error_log("Proficiency checker: User {$userID} has sufficient XP ({$totalXP} >= 3000). Checking quiz completion...");
            // Check if all Beginner quizzes passed with ≥70%
            if (hasPassedAllQuizzesAtLevel($conn, $userID, 'Beginner')) {
                $newLevel = 'Intermediate';
                error_log("Proficiency checker: User {$userID} qualifies for level up to Intermediate!");
                updateUserLevel($conn, $userID, $newLevel);
                return ['oldLevel' => $currentLevel, 'newLevel' => $newLevel];
            } else {
                error_log("Proficiency checker: User {$userID} does not have all Beginner quizzes passed");
            }
        } else {
            error_log("Proficiency checker: User {$userID} needs more XP ({$totalXP} < 3000)");
        }
    }
    // Check progression from Intermediate to Advanced
    elseif ($currentLevel === 'Intermediate') {
        error_log("Proficiency checker: Checking Intermediate -> Advanced for user {$userID}, current XP: {$totalXP}");
        // Need 7500 XP
        if ($totalXP >= 7500) {
            error_log("Proficiency checker: User {$userID} has sufficient XP ({$totalXP} >= 7500). Checking quiz completion...");
            // Check if all Intermediate quizzes passed with ≥70%
            if (hasPassedAllQuizzesAtLevel($conn, $userID, 'Intermediate')) {
                $newLevel = 'Advanced';
                error_log("Proficiency checker: User {$userID} qualifies for level up to Advanced!");
                updateUserLevel($conn, $userID, $newLevel);
                return ['oldLevel' => $currentLevel, 'newLevel' => $newLevel];
            } else {
                error_log("Proficiency checker: User {$userID} does not have all Intermediate quizzes passed");
            }
        } else {
            error_log("Proficiency checker: User {$userID} needs more XP ({$totalXP} < 7500)");
        }
    }
    // If already Advanced, no further progression
    elseif ($currentLevel === 'Advanced') {
        return null;
    }
    
    return null;
}

/**
 * Check if user has passed all quizzes at a given difficulty level
 * @param mysqli $conn Database connection
 * @param string $userID User ID
 * @param string $level Difficulty level ('Beginner', 'Intermediate', 'Advanced')
 * @return bool True if all quizzes passed with ≥70%
 */
function hasPassedAllQuizzesAtLevel($conn, $userID, $level) {
    // Get all active quizzes at this level
    $stmt = $conn->prepare("
        SELECT quizID 
        FROM quiz 
        WHERE difficultyLevel = ? 
        AND isArchive = 0
    ");
    
    if (!$stmt) {
        error_log("Proficiency checker: Failed to prepare quiz query: " . $conn->error);
        return false;
    }
    
    $stmt->bind_param("s", $level);
    $stmt->execute();
    $result = $stmt->get_result();
    
    $allQuizzes = [];
    while ($row = $result->fetch_assoc()) {
        $allQuizzes[] = $row['quizID'];
    }
    $stmt->close();
    
    // If no quizzes at this level, return true (user can progress)
    if (empty($allQuizzes)) {
        error_log("Proficiency checker: No quizzes found at {$level} level, allowing progression");
        return true;
    }
    
    error_log("Proficiency checker: Found " . count($allQuizzes) . " quizzes at {$level} level");
    
    // Check if user has passed all quizzes with ≥70%
    foreach ($allQuizzes as $quizID) {
        if (!hasPassedQuiz($conn, $userID, $quizID)) {
            error_log("Proficiency checker: User {$userID} has NOT passed all {$level} quizzes. Blocking progress.");
            return false;
        }
    }
    
    error_log("Proficiency checker: User {$userID} has passed all {$level} quizzes");
    return true;
}

/**
 * Check if user has passed a specific quiz with ≥70%
 * @param mysqli $conn Database connection
 * @param string $userID User ID
 * @param string $quizID Quiz ID
 * @return bool True if quiz passed with ≥70%
 */
function hasPassedQuiz($conn, $userID, $quizID) {
    // Get user's best attempt for this quiz
    $stmt = $conn->prepare("
        SELECT qa.attemptID, qa.score
        FROM quizattempt qa
        WHERE qa.userID = ? 
        AND qa.quizID = ?
        ORDER BY qa.score DESC
        LIMIT 1
    ");
    
    if (!$stmt) {
        return false;
    }
    
    $stmt->bind_param("ss", $userID, $quizID);
    $stmt->execute();
    $result = $stmt->get_result();
    $attempt = $result->fetch_assoc();
    $stmt->close();
    
    // If user hasn't attempted the quiz, they haven't passed it
    if (!$attempt) {
        error_log("Proficiency checker: User {$userID} has not attempted quiz {$quizID}");
        return false;
    }
    
    $attemptID = $attempt['attemptID'];
    
    // Get actual correct count from quizanswer table (excluding streak bonus)
    $correctCountSql = "SELECT COUNT(*) as correctCount 
                       FROM quizanswer 
                       WHERE attemptID = ? AND isCorrected = 1";
    $correctCountStmt = $conn->prepare($correctCountSql);
    if (!$correctCountStmt) {
        error_log("Proficiency checker: Failed to prepare correct count query: " . $conn->error);
        return false;
    }
    $correctCountStmt->bind_param('s', $attemptID);
    $correctCountStmt->execute();
    $correctCountResult = $correctCountStmt->get_result();
    $correctCountRow = $correctCountResult->fetch_assoc();
    $correctCount = (int)($correctCountRow['correctCount'] ?? 0);
    $correctCountStmt->close();
    
    // For randomized quizzes, max score is 10 (always 10 questions shown)
    $maxScore = 10;
    
    // Calculate percentage based on max score and correct count (not including streak bonus)
    $percentage = $maxScore > 0 ? ($correctCount / $maxScore) * 100 : 0;
    
    // Debug logging
    error_log("Proficiency checker: Quiz {$quizID} - Correct count: {$correctCount}, Max score: {$maxScore}, Percentage: {$percentage}%");
    
    // User passes if they scored ≥70%
    $passed = $percentage >= 70;
    if (!$passed) {
        error_log("Proficiency checker: User {$userID} did not pass quiz {$quizID} (need ≥70%, got {$percentage}%)");
    }
    return $passed;
}

/**
 * Update user's learning level
 * @param mysqli $conn Database connection
 * @param string $userID User ID
 * @param string $newLevel New learning level
 * @return bool True if successful
 */
function updateUserLevel($conn, $userID, $newLevel) {
    error_log("Proficiency checker: Attempting to update user {$userID} to level {$newLevel}");
    $stmt = $conn->prepare("UPDATE users SET learning_level = ? WHERE userID = ?");
    if (!$stmt) {
        error_log("Proficiency checker: Failed to prepare update query: " . $conn->error);
        return false;
    }
    
    $stmt->bind_param("ss", $newLevel, $userID);
    $success = $stmt->execute();
    $stmt->close();
    
    if ($success) {
        error_log("Proficiency checker: ✅ Successfully updated user {$userID} to level {$newLevel}");
    } else {
        error_log("Proficiency checker: ❌ Failed to update user level: " . $conn->error);
    }
    
    return $success;
}

?>

