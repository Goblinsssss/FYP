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

// Error reporting for debugging
error_reporting(E_ALL);
ini_set('display_errors', 1);

header('Content-Type: application/json');

require_once '../config.php';

$method = $_SERVER['REQUEST_METHOD'];
$uri = $_SERVER['REQUEST_URI'];
$conn = getDBConnection();

// Debug logging
error_log('=== EXERCISES.PHP DEBUG ===');
error_log('REQUEST_URI: ' . $uri);
error_log('Query params: ' . json_encode($_GET));

// Parse the URI to get the exercise ID if present
$uri_parts = explode('/', trim(parse_url($uri, PHP_URL_PATH), '/'));
error_log('URI Parts: ' . json_encode($uri_parts));
error_log('URI Parts Count: ' . count($uri_parts));

$exerciseID = null;

// Check if ID is in query parameter first (for direct PHP calls)
if (isset($_GET['id']) && !empty($_GET['id'])) {
    $exerciseID = $_GET['id'];
    error_log('Exercise ID from query param: ' . $exerciseID);
}

// If not in query param, check if it's in the URI path (for .htaccess rewrite)
// URI structure: /FYPs/backend/api/exercises or /FYPs/backend/api/exercises/ID
// uri_parts: ['FYPs', 'backend', 'api', 'exercises'] or ['FYPs', 'backend', 'api', 'exercises', 'ID']
if (!$exerciseID && count($uri_parts) > 4 && $uri_parts[3] === 'exercises') {
    $exerciseID = $uri_parts[4];
    error_log('Exercise ID from URI path: ' . $exerciseID);
}

error_log('Final Exercise ID: ' . ($exerciseID ?: 'null'));

try {
    switch ($method) {
        case 'GET':
            if ($exerciseID) {
                // Get single exercise
                error_log('Getting single exercise: ' . $exerciseID);
                getSingleExercise($conn, $exerciseID);
            } else {
                // Get all exercises
                error_log('Getting all exercises');
                getAllExercises($conn);
            }
            break;
            
        case 'POST':
            // Create new exercise
            createExercise($conn);
            break;
            
        case 'PUT':
            // Update exercise
            if ($exerciseID) {
                updateExercise($conn, $exerciseID);
            } else {
                http_response_code(400);
                echo json_encode(['error' => 'Exercise ID is required for update']);
            }
            break;
            
        default:
            http_response_code(405);
            echo json_encode(['error' => 'Method not allowed']);
            break;
    }
} catch (Exception $e) {
    http_response_code(500);
    echo json_encode(['error' => $e->getMessage()]);
}

function getAllExercises($conn) {
    require_once '../services/access-control.php';
    require_once '../jwt.php';

    $sql = "SELECT 
                ge.exerciseID, 
                ge.adminID, 
                ge.categoryID, 
                ge.difficultyLevel,
                ge.exerciseType,
                ge.totalScore, 
                ge.title, 
                ge.isArchive,
                ge.accessTier,
                c.categoryName
            FROM grammarexercise ge
            LEFT JOIN category c ON ge.categoryID = c.categoryID
            ORDER BY ge.exerciseID DESC";

    $result = $conn->query($sql);
    if (!$result) {
        http_response_code(500);
        echo json_encode(['error' => 'Failed to fetch exercises']);
        return;
    }

    // Attempt to identify user (optional for filtering)
    $userID = null;
    $learningLevel = null;
    $subscriptionTier = null;
    $authHeader = $_SERVER['HTTP_AUTHORIZATION'] ?? $_SERVER['REDIRECT_HTTP_AUTHORIZATION'] ?? null;
    if ($authHeader) {
        $token = str_replace('Bearer ', '', $authHeader);
        $decoded = verifyJWT($token, JWT_SECRET);
        if ($decoded && isset($decoded['id'])) {
            $userID = $decoded['id'];
            // Load user basics
            $stmtU = $conn->prepare("SELECT learning_level, subscriptionTier FROM users WHERE userID = ? LIMIT 1");
            if ($stmtU) {
                $stmtU->bind_param('s', $userID);
                $stmtU->execute();
                $ru = $stmtU->get_result();
                $urow = $ru ? $ru->fetch_assoc() : null;
                if ($urow) {
                    $learningLevel = $urow['learning_level'] ?? null;
                    $subscriptionTier = $urow['subscriptionTier'] ?? 'free';
                }
                $stmtU->close();
            }
        }
    }

    $exercises = [];
    while ($row = $result->fetch_assoc()) {
        $row['isArchive'] = intval($row['isArchive']);
        $row['totalScore'] = intval($row['totalScore']);
    $row['accessTier'] = $row['accessTier'] ?? 'free';
    // Always include user's subscription tier and required tier for frontend logic/sorting
    $row['userSubscriptionTier'] = $subscriptionTier ?? 'free';
    $row['requiredTier'] = $row['accessTier'];
        $row['isAccessible'] = true; // Default to accessible
        $row['accessReason'] = null;

        // TEST exercise / category special handling
        $isTestCategory = ($row['categoryID'] === 'CAT0017');
        $isTestExercise = ($row['exerciseID'] === 'EXERAA00029');
        if ($isTestExercise) {
            $row['isTest'] = true;
        }

        // If user has NO learning level yet (placement needed), only show test category
        if ($userID && ($learningLevel === null || $learningLevel === '')) {
            if (!$isTestCategory && !$isTestExercise) {
                $row['isAccessible'] = false;
                $row['accessReason'] = 'placement_required';
            }
        }

        // Difficulty filtering based on user level (after placement)
        if ($row['isAccessible'] && $learningLevel && $learningLevel !== '') {
            $allowedDiffs = [];
            if ($learningLevel === 'Beginner') {
                $allowedDiffs = ['Beginner'];
            } elseif ($learningLevel === 'Intermediate') {
                $allowedDiffs = ['Beginner', 'Intermediate'];
            } elseif ($learningLevel === 'Advanced') {
                $allowedDiffs = ['Beginner', 'Intermediate', 'Advanced'];
            }
            // Treat 'All' difficulty and test exercise/category as always allowed
            if ($row['difficultyLevel'] !== 'All' && !$isTestExercise && !$isTestCategory && !in_array($row['difficultyLevel'], $allowedDiffs, true)) {
                $row['isAccessible'] = false;
                $row['accessReason'] = 'difficulty_too_high';
            }
        }

        // Note: Do NOT gate difficulty by subscription tier; only by learning level.

        // Access tier filtering (free/premium/pro)
        if ($row['isAccessible'] && $userID) {
            $tierCheck = checkTierAccess($conn, $userID, $row['accessTier']);
            if (!$tierCheck['allowed']) {
                // Mark as inaccessible due to subscription
                $row['isAccessible'] = false;
                $row['accessReason'] = 'subscription_required';
                $row['requiredTier'] = $row['accessTier'];
            }
            $row['tierAccessReason'] = $tierCheck['reason'];
        }

        // Check if user has attempted this exercise
        $row['hasAttempted'] = false;
        if ($userID) {
            $stmtAttempt = $conn->prepare("SELECT 1 FROM exerciseattempt WHERE userID = ? AND exerciseID = ? LIMIT 1");
            if ($stmtAttempt) {
                $stmtAttempt->bind_param('ss', $userID, $row['exerciseID']);
                $stmtAttempt->execute();
                $resultAttempt = $stmtAttempt->get_result();
                $row['hasAttempted'] = $resultAttempt && $resultAttempt->num_rows > 0;
                $stmtAttempt->close();
            }
        }

        $exercises[] = $row;
    }

    echo json_encode($exercises);
}

function getSingleExercise($conn, $exerciseID) {
    // Get exercise details with category name
    $sql = "SELECT 
                ge.exerciseID, 
                ge.adminID, 
                ge.categoryID, 
                ge.difficultyLevel,
                ge.exerciseType,
                ge.totalScore, 
                ge.title, 
                ge.isArchive,
                ge.accessTier,
                c.categoryName
            FROM grammarexercise ge
            LEFT JOIN category c ON ge.categoryID = c.categoryID
            WHERE ge.exerciseID = ?";
    
    $stmt = $conn->prepare($sql);
    $stmt->bind_param("s", $exerciseID);
    $stmt->execute();
    $result = $stmt->get_result();
    
    if ($row = $result->fetch_assoc()) {
        // Check user access if authenticated
        require_once '../services/access-control.php';
        require_once '../jwt.php';
        
        $userID = null;
        $authHeader = null;
        if (isset($_SERVER['HTTP_AUTHORIZATION'])) {
            $authHeader = $_SERVER['HTTP_AUTHORIZATION'];
        } elseif (isset($_SERVER['REDIRECT_HTTP_AUTHORIZATION'])) {
            $authHeader = $_SERVER['REDIRECT_HTTP_AUTHORIZATION'];
        }
        
        if ($authHeader) {
            $token = str_replace('Bearer ', '', $authHeader);
            $decoded = verifyJWT($token, JWT_SECRET);
            if ($decoded && isset($decoded['id'])) {
                $userID = $decoded['id'];
            }
        }
        
        // Load user basic info if logged in for filtering
        $learningLevel = null;
        if ($userID) {
            $stmtU = $conn->prepare("SELECT learning_level, subscriptionTier FROM users WHERE userID = ? LIMIT 1");
            if ($stmtU) {
                $stmtU->bind_param('s', $userID);
                $stmtU->execute();
                $ru = $stmtU->get_result();
                $urow = $ru ? $urow = $ru->fetch_assoc() : null;
                if ($urow) {
                    $learningLevel = $urow['learning_level'] ?? null;
                    $row['userSubscriptionTier'] = $urow['subscriptionTier'] ?? 'free';
                }
                $stmtU->close();
            }
        }

        $isTestCategory = ($row['categoryID'] === 'CAT0017');
        $isTestExercise = ($row['exerciseID'] === 'EXERAA00029');
        if ($isTestExercise) { $row['isTest'] = true; }

        // If user unplaced (no learning_level) and this is not test, block
        if ($userID && ($learningLevel === null || $learningLevel === '') && !$isTestExercise && !$isTestCategory) {
            http_response_code(403);
            echo json_encode(['error' => 'Placement required. Complete the test first.', 'placementRequired' => true]);
            $stmt->close();
            return;
        }

        // Difficulty-based filtering when placed (learning level)
        if ($userID && $learningLevel) {
            $allowedDiffs = [];
            if ($learningLevel === 'Beginner') {
                $allowedDiffs = ['Beginner'];
            } elseif ($learningLevel === 'Intermediate') {
                $allowedDiffs = ['Beginner', 'Intermediate'];
            } elseif ($learningLevel === 'Advanced') {
                $allowedDiffs = ['Beginner', 'Intermediate', 'Advanced'];
            }
            // Allow test exercise/category and 'All' difficulty regardless of band
            if ($row['difficultyLevel'] !== 'All' && !$isTestExercise && !$isTestCategory && !in_array($row['difficultyLevel'], $allowedDiffs, true)) {
                http_response_code(403);
                echo json_encode(['error' => 'Exercise above your current learning band', 'reason' => 'difficulty_restricted']);
                $stmt->close();
                return;
            }
        }

        // Removed subscription-tier difficulty cap: subscription only gates accessTier (content tier), not difficulty level.

        // Tier access enforcement
        if ($userID) {
            $tierCheck = checkTierAccess($conn, $userID, $row['accessTier'] ?? 'free');
            if (!$tierCheck['allowed']) {
                http_response_code(403);
                echo json_encode(['error' => 'Upgrade required for this content', 'reason' => $tierCheck['reason'], 'subscriptionRequired' => true]);
                $stmt->close();
                return;
            }
            $row['tierAccessReason'] = $tierCheck['reason'];
        }
        // Always include required and user tiers for frontend display
        $row['requiredTier'] = $row['accessTier'] ?? 'free';
        if (!isset($row['userSubscriptionTier'])) {
            // If not set earlier, fetch user's subscription tier
            if (!empty($userID)) {
                $stmtUT = $conn->prepare("SELECT subscriptionTier FROM users WHERE userID = ? LIMIT 1");
                if ($stmtUT) {
                    $stmtUT->bind_param('s', $userID);
                    $stmtUT->execute();
                    $resUT = $stmtUT->get_result();
                    $uT = $resUT ? $resUT->fetch_assoc() : null;
                    $row['userSubscriptionTier'] = $uT['subscriptionTier'] ?? 'free';
                    $stmtUT->close();
                } else {
                    $row['userSubscriptionTier'] = 'free';
                }
            } else {
                $row['userSubscriptionTier'] = 'free';
            }
        }

        // Check if user has attempted this exercise
        $row['hasAttempted'] = false;
        if ($userID) {
            $stmtAttempt = $conn->prepare("SELECT 1 FROM exerciseattempt WHERE userID = ? AND exerciseID = ? LIMIT 1");
            if ($stmtAttempt) {
                $stmtAttempt->bind_param('ss', $userID, $exerciseID);
                $stmtAttempt->execute();
                $resultAttempt = $stmtAttempt->get_result();
                $row['hasAttempted'] = $resultAttempt && $resultAttempt->num_rows > 0;
                $stmtAttempt->close();
            }
        }

        // Convert numeric fields to integers
        $row['isArchive'] = intval($row['isArchive']);
        $row['totalScore'] = intval($row['totalScore']);
        $exercise = $row;
        
        // Fetch questions for this exercise
    $sqlQuestions = "SELECT questionID, questionText, correctAnswer, explanation, marks 
            FROM grammarquestion 
            WHERE exerciseID = ? 
            ORDER BY questionID ASC";
        
        $stmtQuestions = $conn->prepare($sqlQuestions);
        $stmtQuestions->bind_param("s", $exerciseID);
        $stmtQuestions->execute();
        $resultQuestions = $stmtQuestions->get_result();
        
        $questions = [];
        $questionOrder = 0;
        while ($question = $resultQuestions->fetch_assoc()) {
            $questionOrder++;
            // Fetch options for this question
            $sqlOptions = "SELECT optionID, optionLabel, optionText 
                          FROM grammaroptions 
                          WHERE questionID = ? 
                          ORDER BY optionLabel ASC";
            
            $stmtOptions = $conn->prepare($sqlOptions);
            $stmtOptions->bind_param("s", $question['questionID']);
            $stmtOptions->execute();
            $resultOptions = $stmtOptions->get_result();
            
            $options = [];
            while ($option = $resultOptions->fetch_assoc()) {
                $options[] = [
                    'id' => $option['optionID'],
                    'optionID' => $option['optionID'],
                    'label' => $option['optionLabel'],
                    'optionLabel' => $option['optionLabel'],
                    'text' => $option['optionText'],
                    'optionText' => $option['optionText'],
                    'questionID' => $question['questionID']
                ];
            }
            
            $question['options'] = $options;
            // For test exercise remove explanations & inject special content
            if ($isTestExercise) {
                // Blank explanation
                $question['explanation'] = '';
                // Add reading passage to block C2 starting at Q51 (questionOrder 51 corresponds to overall numbering)
                if ($questionOrder === 51) {
                    $question['readingPassage'] = "Aaron Ralston's Story\nAaron Ralston, a 27-year-old mountain sports fanatic from Colorado in the United States, found himself in dire straits alone in a canyon in the desert when a 500 pound rock came crashing down the canyon to smash his right hand and trap it against the canyon wall. A terrible accident, but the situation was made all the more serious, because on this occasion Aaron had failed to tell anyone where he was going. He left his bike and then walked down the Blue John canyon. No one had the slightest idea where he was.\n\nAfter three days of not seeing or hearing any sign of life Aaron realized he would die there if he didn't do something drastic. The course of action was horrific, but there was no other way. He had to amputate his right hand. Fortunately, he had some straps that he could use to make a tourniquet to stop himself bleeding to death when he cut the arteries.\n\nAfter another 24 hours of pain and despair, the idea and the strength came to him in a flash on the sixth day. With a final burst of energy, he broke both bones in his arm and freed himself. He then found a way of lowering himself down a 20 foot drop in the canyon with a rope and only his left arm, and then started walking the 10 miles back to his car. He would have bled to death if it hadn't been for the rescue helicopter that just happened to be flying overhead.\n\nFor Ralston, there was a spiritual dimension to the experience. In his news conference, he said, \"I may never fully understand the spiritual aspects of what I experienced, but I will try. The source of the power I felt was the thoughts and prayers of many people, most of whom I will never know.\"";
                }
                if ($questionOrder === 55) {
                    $question['videoUrl'] = 'https://www.youtube.com/watch?v=N9mEJEN76B4';
                }
            }
            $question['id'] = $question['questionID'];
            $questions[] = $question;
            
            $stmtOptions->close();
        }
        
        $exercise['questions'] = $questions;
        $stmtQuestions->close();
        
        // Add hasAttempted flag for all exercises if user is logged in
        if ($userID) {
            $stmtAtt = $conn->prepare("SELECT attemptID FROM exerciseattempt WHERE userID = ? AND exerciseID = ? LIMIT 1");
            if ($stmtAtt) {
                $stmtAtt->bind_param('ss', $userID, $exerciseID);
                $stmtAtt->execute();
                $rAtt = $stmtAtt->get_result();
                $exercise['hasAttempted'] = $rAtt && $rAtt->num_rows > 0;
                $stmtAtt->close();
            } else {
                $exercise['hasAttempted'] = false;
            }
        } else {
            $exercise['hasAttempted'] = false;
        }
        
        echo json_encode($exercise);
    } else {
        http_response_code(404);
        echo json_encode(['error' => 'Exercise not found']);
    }
    
    $stmt->close();
}

function generateCustomExerciseID($conn) {
    $sql = "SELECT exerciseID FROM grammarexercise ORDER BY exerciseID DESC LIMIT 1";
    $result = $conn->query($sql);
    
    $nextNumber = 1;
    if ($result && $row = $result->fetch_assoc()) {
        // Extract number from last ID (e.g., EXERAA00001 -> 1)
        $lastID = $row['exerciseID'];
        $lastNumber = (int)substr($lastID, -5);
        $nextNumber = $lastNumber + 1;
    }
    
    // Format: EXERAA00001
    return 'EXERAA' . str_pad($nextNumber, 5, '0', STR_PAD_LEFT);
}

function generateCustomQuestionID($conn) {
    $sql = "SELECT questionID FROM grammarquestion ORDER BY questionID DESC LIMIT 1";
    $result = $conn->query($sql);
    
    $nextNumber = 1;
    if ($result && $row = $result->fetch_assoc()) {
        // Extract number from last ID (e.g., GQUESAA0001 -> 1)
        $lastID = $row['questionID'];
        $lastNumber = (int)substr($lastID, -4);
        $nextNumber = $lastNumber + 1;
    }
    
    // Format: GQUESAA0001 (matches your database format)
    return 'GQUESAA' . str_pad($nextNumber, 4, '0', STR_PAD_LEFT);
}

function generateCustomOptionID($conn) {
    $sql = "SELECT optionID FROM grammaroptions ORDER BY optionID DESC LIMIT 1";
    $result = $conn->query($sql);
    
    $nextNumber = 1;
    if ($result && $row = $result->fetch_assoc()) {
        // Extract number from last ID (e.g., GOPTAA00001 -> 1)
        $lastID = $row['optionID'];
        $lastNumber = (int)substr($lastID, -5);
        $nextNumber = $lastNumber + 1;
    }
    
    // Format: GOPTAA00001
    return 'GOPTAA' . str_pad($nextNumber, 5, '0', STR_PAD_LEFT);
}

function createExercise($conn) {
    $data = json_decode(file_get_contents('php://input'), true);
    
    // Validate required fields
    if (!isset($data['title']) || !isset($data['difficultyLevel']) || !isset($data['categoryID'])) {
        http_response_code(400);
        echo json_encode(['error' => 'Title, difficulty level, and category are required']);
        return;
    }
    
    // Validate title
    $title = trim($data['title']);
    if (strlen($title) < 3) {
        http_response_code(400);
        echo json_encode(['error' => 'Exercise title must be at least 3 characters']);
        return;
    }
    if (strlen($title) > 200) {
        http_response_code(400);
        echo json_encode(['error' => 'Exercise title must not exceed 200 characters']);
        return;
    }
    
    if (!isset($data['questions']) || !is_array($data['questions']) || count($data['questions']) === 0) {
        http_response_code(400);
        echo json_encode(['error' => 'At least one question is required']);
        return;
    }
    
    // Get admin ID from token or session
    $adminID = $data['adminID'] ?? null;
    
    if (!$adminID) {
        http_response_code(400);
        echo json_encode(['error' => 'Admin ID is required']);
        return;
    }
    
    // Check for duplicate title (case-insensitive and trimmed)
    $checkTitle = $conn->prepare("SELECT exerciseID FROM grammarexercise WHERE LOWER(TRIM(title)) = LOWER(TRIM(?))");
    $checkTitle->bind_param("s", $title);
    $checkTitle->execute();
    $checkTitle->store_result();
    
    if ($checkTitle->num_rows > 0) {
        http_response_code(400);
        echo json_encode(['error' => 'Exercise title already exists']);
        $checkTitle->close();
        return;
    }
    $checkTitle->close();
    
    // Validate questions
    $exerciseType = $data['exerciseType'] ?? 'Multiple Choice';
    $questionTexts = [];
    
    foreach ($data['questions'] as $index => $question) {
        if (empty($question['questionText'])) {
            http_response_code(400);
            echo json_encode(['error' => "Question " . ($index + 1) . ": Question text is required"]);
            return;
        }
        
        $questionText = trim($question['questionText']);
        if (strlen($questionText) < 5) {
            http_response_code(400);
            echo json_encode(['error' => "Question " . ($index + 1) . ": Question text must be at least 5 characters"]);
            return;
        }
        
        $questionTextLower = strtolower($questionText);
        if (in_array($questionTextLower, $questionTexts)) {
            http_response_code(400);
            echo json_encode(['error' => "Question " . ($index + 1) . ": Duplicate question text found"]);
            return;
        }
        $questionTexts[] = $questionTextLower;
        
        // Validate marks
        $marks = intval($question['marks'] ?? 1);
        if ($marks < 1 || $marks > 100) {
            http_response_code(400);
            echo json_encode(['error' => "Question " . ($index + 1) . ": Marks must be between 1 and 100"]);
            return;
        }
        
        // Validate options
        if ($exerciseType === 'Multiple Choice') {
            if (!isset($question['options']) || empty($question['options'])) {
                http_response_code(400);
                echo json_encode(['error' => "Question " . ($index + 1) . ": At least 2 options are required"]);
                return;
            }
            
            // Check for duplicate options
            $optionTexts = [];
            foreach ($question['options'] as $label => $optionText) {
                $optionTextTrimmed = trim($optionText);
                if (empty($optionTextTrimmed)) {
                    http_response_code(400);
                    echo json_encode(['error' => "Question " . ($index + 1) . ": All options must have text"]);
                    return;
                }
                
                $optionTextLower = strtolower($optionTextTrimmed);
                if (in_array($optionTextLower, $optionTexts)) {
                    http_response_code(400);
                    echo json_encode(['error' => "Question " . ($index + 1) . ": Duplicate options are not allowed"]);
                    return;
                }
                $optionTexts[] = $optionTextLower;
            }
            
            // Validate correct answer
            if (empty($question['correctAnswer'])) {
                http_response_code(400);
                echo json_encode(['error' => "Question " . ($index + 1) . ": Correct answer is required"]);
                return;
            }
            
            if (!isset($question['options'][$question['correctAnswer']])) {
                http_response_code(400);
                echo json_encode(['error' => "Question " . ($index + 1) . ": Correct answer must match one of the option labels"]);
                return;
            }
        } else if ($exerciseType === 'Fill in the Blank') {
            if (!isset($question['options']) || empty($question['options'])) {
                http_response_code(400);
                echo json_encode(['error' => "Question " . ($index + 1) . ": At least 1 blank/answer is required"]);
                return;
            }
            
            // Check all blanks have answers
            foreach ($question['options'] as $option) {
                if (empty(trim($option['text']))) {
                    http_response_code(400);
                    echo json_encode(['error' => "Question " . ($index + 1) . ": All blanks must have answers"]);
                    return;
                }
            }
        }
    }
    
    // Start transaction
    $conn->begin_transaction();
    
    try {
        // Generate Exercise ID
        $exerciseID = generateCustomExerciseID($conn);
        
        // Extract exercise data
        $difficultyLevel = $data['difficultyLevel'];
        $categoryID = $data['categoryID'];
        $totalScore = intval($data['totalScore'] ?? 0);
        
        // Insert into grammarexercise table first
        $sqlExercise = "INSERT INTO grammarexercise (exerciseID, title, difficultyLevel, exerciseType, categoryID, totalScore, adminID, isArchive) 
                        VALUES (?, ?, ?, ?, ?, ?, ?, 0)";
        
        $stmtExercise = $conn->prepare($sqlExercise);
        // s=string, i=integer - totalScore is integer, adminID is string (ADM001)
        $stmtExercise->bind_param("sssssis", $exerciseID, $title, $difficultyLevel, $exerciseType, $categoryID, $totalScore, $adminID);
        
        if (!$stmtExercise->execute()) {
            throw new Exception('Failed to insert exercise: ' . $stmtExercise->error);
        }
        $stmtExercise->close();
        
        // Process each question
        $questionIDs = [];
        foreach ($data['questions'] as $question) {
            $questionID = generateCustomQuestionID($conn);
            $questionIDs[] = $questionID;
            
            $questionText = $question['questionText'] ?? '';
            $correctAnswer = $question['correctAnswer'] ?? '';
            $explanation = $question['explanation'] ?? '';
            $marks = $question['marks'] ?? 1;
            
            // Insert into grammarquestion table
            $sqlQuestion = "INSERT INTO grammarquestion (questionID, exerciseID, questionText, correctAnswer, explanation, marks) 
                            VALUES (?, ?, ?, ?, ?, ?)";
            
            $stmtQuestion = $conn->prepare($sqlQuestion);
            $stmtQuestion->bind_param("sssssi", $questionID, $exerciseID, $questionText, $correctAnswer, $explanation, $marks);
            
            if (!$stmtQuestion->execute()) {
                throw new Exception('Failed to insert question');
            }
            $stmtQuestion->close();
            
            // Insert options
            if (isset($question['options']) && is_array($question['options'])) {
                // For Multiple Choice: options is associative array {A: "text", B: "text", ...}
                // For Fill in the Blank: options is indexed array [{label: "1", text: "answer", isCorrect: true}, ...]
                
                // Check if it's an associative array (Multiple Choice) or indexed array (Fill in the Blank)
                $isAssoc = array_keys($question['options']) !== range(0, count($question['options']) - 1);
                
                if ($isAssoc) {
                    // Multiple Choice format
                    $optionLabels = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J'];
                    
                    foreach ($optionLabels as $label) {
                        if (isset($question['options'][$label])) {
                            $optionID = generateCustomOptionID($conn);
                            $optionText = $question['options'][$label];
                            
                            // Check if this option is the correct answer
                            $isCorrect = ($label === $correctAnswer) ? 1 : 0;
                            
                            $sqlOption = "INSERT INTO grammaroptions (optionID, questionID, optionLabel, optionText, isCorrect) 
                                          VALUES (?, ?, ?, ?, ?)";
                            
                            $stmtOption = $conn->prepare($sqlOption);
                            $stmtOption->bind_param("ssssi", $optionID, $questionID, $label, $optionText, $isCorrect);
                            
                            if (!$stmtOption->execute()) {
                                throw new Exception('Failed to insert option');
                            }
                            $stmtOption->close();
                        }
                    }
                } else {
                    // Fill in the Blank format - all answers are correct (isCorrect = 1)
                    foreach ($question['options'] as $option) {
                        $optionID = generateCustomOptionID($conn);
                        $label = $option['label'] ?? '';
                        $text = $option['text'] ?? '';
                        
                        $sqlOption = "INSERT INTO grammaroptions (optionID, questionID, optionLabel, optionText, isCorrect) 
                                      VALUES (?, ?, ?, ?, 1)";
                        
                        $stmtOption = $conn->prepare($sqlOption);
                        $stmtOption->bind_param("ssss", $optionID, $questionID, $label, $text);
                        
                        if (!$stmtOption->execute()) {
                            throw new Exception('Failed to insert option');
                        }
                        $stmtOption->close();
                    }
                }
            }
        }
        
        // Commit transaction
        $conn->commit();
        
        http_response_code(201);
        echo json_encode([
            'message' => 'Exercise, questions, and options created successfully',
            'exerciseID' => $exerciseID,
            'questionIDs' => $questionIDs
        ]);
    } catch (Exception $e) {
        // Rollback transaction on error
        $conn->rollback();
        http_response_code(500);
        echo json_encode(['error' => $e->getMessage()]);
    }
}

function updateExercise($conn, $exerciseID) {
    $data = json_decode(file_get_contents('php://input'), true);
    
    // Log received data
    $receivedData = json_encode($data);
    error_log("=== RECEIVED DATA ===");
    error_log($receivedData);
    
    // If only isArchive is provided, do a simple archive/unarchive update
    if (isset($data['isArchive']) && !isset($data['title']) && !isset($data['difficultyLevel'])) {
        $isArchive = intval($data['isArchive']);
        
        error_log("=== SIMPLE ARCHIVE UPDATE ===");
        error_log("Exercise ID: " . $exerciseID);
        error_log("Is Archive: " . $isArchive);
        
        $sql = "UPDATE grammarexercise SET isArchive = ? WHERE exerciseID = ?";
        
        $stmt = $conn->prepare($sql);
        $stmt->bind_param("is", $isArchive, $exerciseID);
        
        if ($stmt->execute()) {
            error_log("Affected rows: " . $stmt->affected_rows);
            
            if ($stmt->affected_rows > 0) {
                echo json_encode(['message' => 'Exercise updated successfully']);
            } else {
                http_response_code(404);
                echo json_encode(['error' => 'Exercise not found']);
            }
        } else {
            error_log("SQL Error: " . $stmt->error);
            http_response_code(500);
            echo json_encode(['error' => 'Failed to update exercise: ' . $stmt->error]);
        }
        
        $stmt->close();
    } else {
        // Full update - Add validation
        if (!isset($data['title']) || !isset($data['difficultyLevel']) || !isset($data['categoryID'])) {
            http_response_code(400);
            echo json_encode(['error' => 'Title, difficulty level, and category are required']);
            return;
        }
        
        // Validate title
        $title = trim($data['title']);
        if (strlen($title) < 3) {
            http_response_code(400);
            echo json_encode(['error' => 'Exercise title must be at least 3 characters']);
            return;
        }
        if (strlen($title) > 200) {
            http_response_code(400);
            echo json_encode(['error' => 'Exercise title must not exceed 200 characters']);
            return;
        }
        
        // Check for duplicate title (excluding current exercise, case-insensitive and trimmed)
        $checkTitle = $conn->prepare("SELECT exerciseID FROM grammarexercise WHERE LOWER(TRIM(title)) = LOWER(TRIM(?)) AND exerciseID != ?");
        $checkTitle->bind_param("ss", $title, $exerciseID);
        $checkTitle->execute();
        $checkTitle->store_result();
        
        if ($checkTitle->num_rows > 0) {
            http_response_code(400);
            echo json_encode(['error' => 'Exercise title already exists']);
            $checkTitle->close();
            return;
        }
        $checkTitle->close();
        
        $title = $data['title'];
        $difficultyLevel = $data['difficultyLevel'];
        $exerciseType = $data['exerciseType'] ?? 'Multiple Choice';
        $categoryID = $data['categoryID'] ?? null;
        $totalScore = intval($data['totalScore'] ?? 0);
        $adminID = $data['adminID'] ?? null;
        $isArchive = intval($data['isArchive'] ?? 0);
        
        // Log the values being updated
        error_log("=== UPDATE REQUEST ===");
        error_log("Exercise ID: " . $exerciseID);
        error_log("Title: " . $title);
        error_log("Difficulty: " . $difficultyLevel);
        error_log("Type: " . $exerciseType);
        error_log("Category: " . $categoryID);
        error_log("Total Score: " . $totalScore);
        error_log("Admin ID: " . $adminID);
        error_log("Is Archive: " . $isArchive);
        
        $sql = "UPDATE grammarexercise 
                SET title = ?, difficultyLevel = ?, exerciseType = ?, categoryID = ?, totalScore = ?, adminID = ?, isArchive = ? 
                WHERE exerciseID = ?";
        
        $stmt = $conn->prepare($sql);
        // s=string, i=integer - totalScore and isArchive are integers, adminID is string (ADM001)
        $stmt->bind_param("ssssisis", $title, $difficultyLevel, $exerciseType, $categoryID, $totalScore, $adminID, $isArchive, $exerciseID);
        
        if ($stmt->execute()) {
            error_log("Affected rows: " . $stmt->affected_rows);
            // Check if exercise exists first
            $checkStmt = $conn->prepare("SELECT exerciseID FROM grammarexercise WHERE exerciseID = ?");
            $checkStmt->bind_param("s", $exerciseID);
            $checkStmt->execute();
            $checkResult = $checkStmt->get_result();
            
            if ($checkResult->num_rows === 0) {
                http_response_code(404);
                echo json_encode(['error' => 'Exercise not found', 'exerciseID' => $exerciseID]);
            } else if ($stmt->affected_rows > 0) {
                echo json_encode(['message' => 'Exercise updated successfully']);
            } else {
                // No rows affected means data is identical - still success
                echo json_encode(['message' => 'Exercise updated successfully (no changes)']);
            }
            $checkStmt->close();
        } else {
            http_response_code(500);
            echo json_encode(['error' => 'Failed to update exercise: ' . $stmt->error]);
        }
        
        $stmt->close();
    }
}

$conn->close();
?>
