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

// Debug: Log all GET parameters
error_log('==== QUIZ API DEBUG ====');
error_log('$_GET: ' . print_r($_GET, true));
error_log('$_SERVER[REQUEST_URI]: ' . $_SERVER['REQUEST_URI']);
error_log('$_SERVER[QUERY_STRING]: ' . ($_SERVER['QUERY_STRING'] ?? 'empty'));
error_log('Request URI: ' . $uri);

// Parse the URI to get the quiz ID if present
$uri_parts = explode('/', trim(parse_url($uri, PHP_URL_PATH), '/'));
$quizID = null;

// Check if ID is in query parameter first (for direct PHP calls)
// Try multiple methods to get the ID
if (isset($_GET['id']) && !empty($_GET['id'])) {
    $quizID = $_GET['id'];
    error_log('✅ Quiz ID from $_GET[id]: ' . $quizID);
} elseif (isset($_REQUEST['id']) && !empty($_REQUEST['id'])) {
    $quizID = $_REQUEST['id'];
    error_log('✅ Quiz ID from $_REQUEST[id]: ' . $quizID);
} elseif (!empty($_SERVER['QUERY_STRING']) && strpos($_SERVER['QUERY_STRING'], 'id=') !== false) {
    parse_str($_SERVER['QUERY_STRING'], $params);
    if (isset($params['id']) && !empty($params['id'])) {
        $quizID = $params['id'];
        error_log('✅ Quiz ID from QUERY_STRING parsing: ' . $quizID);
    }
} else {
    error_log('❌ No ID found in query parameters!');
    error_log('$_GET: ' . var_export($_GET, true));
    error_log('$_REQUEST: ' . var_export($_REQUEST, true));
    error_log('QUERY_STRING: ' . ($_SERVER['QUERY_STRING'] ?? 'empty'));
}

// If not in query param, check if it's in the URI path (for .htaccess rewrite)
// URI structure: /backend/api/quizzes or /backend/api/quizzes/ID
if (!$quizID && count($uri_parts) > 3 && $uri_parts[2] === 'quizzes.php') {
    $quizID = $uri_parts[3];
    error_log('✅ Quiz ID from URI path: ' . $quizID);
}

error_log('📌 Final Quiz ID: ' . ($quizID ?: 'NULL - will call getAllQuizzes'));
error_log('========================');

try {
    switch ($method) {
        case 'GET':
            error_log('GET request: quizID = ' . var_export($quizID, true));
            
            if ($quizID) {
                // Get single quiz
                error_log('Calling getSingleQuiz with ID: ' . $quizID);
                getSingleQuiz($conn, $quizID);
            } else {
                // Get all quizzes
                error_log('Calling getAllQuizzes (no ID found)');
                getAllQuizzes($conn);
            }
            break;
            
        case 'POST':
            // Create new quiz
            createQuiz($conn);
            break;
            
        case 'PUT':
            // Update quiz
            if ($quizID) {
                updateQuiz($conn, $quizID);
            } else {
                http_response_code(400);
                echo json_encode(['error' => 'Quiz ID is required for update']);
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

function getAllQuizzes($conn) {
    error_log('📋 getAllQuizzes called (returning array)');
    
    require_once '../services/access-control.php';
    require_once '../jwt.php';
    
    // Try to get user ID from auth header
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
    
    // Get user tier and level if authenticated
    $userTier = 'free';
    $userLevel = null;
    if ($userID) {
        $userStmt = $conn->prepare("SELECT learning_level, subscriptionTier FROM users WHERE userID = ?");
        if ($userStmt) {
            $userStmt->bind_param('s', $userID);
            $userStmt->execute();
            $userRes = $userStmt->get_result();
            if ($userRow = $userRes->fetch_assoc()) {
                $userLevel = $userRow['learning_level'] ?? null;
                $userTier = strtolower($userRow['subscriptionTier'] ?? 'free');
            }
            $userStmt->close();
        }
    }
    
    // Attempt to include accessTier if the column exists (similar to grammarexercise)
    $hasAccessTier = false;
    $colCheck = $conn->query("SHOW COLUMNS FROM quiz LIKE 'accessTier'");
    if ($colCheck && $colCheck->num_rows > 0) {
        $hasAccessTier = true;
    }

    $sql = "SELECT 
                q.quizID, 
                q.adminID, 
                q.categoryID, 
                q.title, 
                q.difficultyLevel,
                q.totalQuestions,
                q.xpReward,
                q.timeLimit,
                q.isArchive," .
                ($hasAccessTier ? " q.accessTier," : "") . "
                c.categoryName
            FROM quiz q
            LEFT JOIN category c ON q.categoryID = c.categoryID
            ORDER BY q.quizID DESC";
    
    $result = $conn->query($sql);
    
    if ($result) {
        $quizzes = [];
        while ($row = $result->fetch_assoc()) {
            // Convert numeric fields to integers
            $row['isArchive'] = intval($row['isArchive']);
            $row['totalQuestions'] = intval($row['totalQuestions']);
            $row['xpReward'] = intval($row['xpReward']);
            $row['timeLimit'] = intval($row['timeLimit']);
            
            // Normalize access tier (if present); default to 'free'
            $row['accessTier'] = $hasAccessTier ? ($row['accessTier'] ?? 'free') : 'free';
            $row['userSubscriptionTier'] = $userTier;
            $row['requiredTier'] = $row['accessTier'];
            $row['isAccessible'] = true; // Default to accessible then apply gates
            $row['accessReason'] = null;
            
            // LEARNING LEVEL gate first (same pattern as exercises.php)
            if ($userID) {
                $difficulty = $row['difficultyLevel'] ?? 'Beginner';
                
                // Check learning level access (difficulty filtering)
                if ($userLevel && $userLevel !== '') {
                    $allowedDiffs = [];
                    if ($userLevel === 'Beginner') {
                        $allowedDiffs = ['Beginner'];
                    } elseif ($userLevel === 'Intermediate') {
                        $allowedDiffs = ['Beginner', 'Intermediate'];
                    } elseif ($userLevel === 'Advanced') {
                        $allowedDiffs = ['Beginner', 'Intermediate', 'Advanced'];
                    } elseif ($userLevel === 'Upper_Advanced') {
                        $allowedDiffs = ['Beginner', 'Intermediate', 'Advanced'];
                    }
                    
                    // Check if difficulty is allowed (treat 'All' as always allowed)
                    if ($difficulty !== 'All' && !in_array($difficulty, $allowedDiffs, true)) {
                        $row['isAccessible'] = false;
                        $row['accessReason'] = 'difficulty_too_high';
                    }
                } elseif ($userLevel === null || $userLevel === '') {
                    // No level yet - only show Beginner
                    if ($difficulty !== 'Beginner' && $difficulty !== 'All') {
                        $row['isAccessible'] = false;
                        $row['accessReason'] = 'placement_required';
                    }
                }

                // SUBSCRIPTION TIER gate (only if still accessible and accessTier not free)
                if ($row['isAccessible'] && $row['accessTier'] !== 'free') {
                    $tierCheck = checkTierAccess($conn, $userID, $row['accessTier']);
                    if (!$tierCheck['allowed']) {
                        $row['isAccessible'] = false;
                        $row['accessReason'] = 'subscription_required';
                        $row['tierAccessReason'] = $tierCheck['reason'];
                    } else {
                        $row['tierAccessReason'] = $tierCheck['reason'];
                    }
                }
            } else {
                // Not authenticated: only show free tier Beginner/All items
                $difficulty = $row['difficultyLevel'] ?? 'Beginner';
                if ($row['accessTier'] !== 'free') {
                    $row['isAccessible'] = false;
                    $row['accessReason'] = 'subscription_required';
                } else {
                    $row['isAccessible'] = ($difficulty === 'Beginner' || $difficulty === 'All');
                    $row['accessReason'] = $row['isAccessible'] ? 'free_content' : 'level_required';
                }
            }
            
            $quizzes[] = $row;
        }
        echo json_encode($quizzes);
    } else {
        http_response_code(500);
        echo json_encode(['error' => 'Failed to fetch quizzes']);
    }
}

function getSingleQuiz($conn, $quizID) {
    error_log('🎯 getSingleQuiz called with ID: ' . $quizID);
    
    // Get quiz details with category name
    $sql = "SELECT 
                q.quizID, 
                q.adminID, 
                q.categoryID, 
                q.title, 
                q.difficultyLevel,
                q.totalQuestions,
                q.xpReward,
                q.timeLimit,
                q.isArchive,
                c.categoryName
            FROM quiz q
            LEFT JOIN category c ON q.categoryID = c.categoryID
            WHERE q.quizID = ?";
    
    $stmt = $conn->prepare($sql);
    $stmt->bind_param("s", $quizID);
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
        
        // If user is logged in, check access
        if ($userID && isset($row['difficultyLevel'])) {
            $accessCheck = checkContentAccess($conn, $userID, $row['difficultyLevel']);
            
            if (!$accessCheck['allowed']) {
                http_response_code(403);
                echo json_encode([
                    'error' => $accessCheck['message'] ?? 'Access denied',
                    'reason' => $accessCheck['reason'],
                    'requiresPayment' => $accessCheck['requiresPayment']
                ]);
                $stmt->close();
                return;
            }
            
            // Add access info to response
            $row['accessInfo'] = [
                'allowed' => true,
                'reason' => $accessCheck['reason']
            ];
        }
        
        // Convert numeric fields to integers
        $row['isArchive'] = intval($row['isArchive']);
        $row['totalQuestions'] = intval($row['totalQuestions']);
        $row['xpReward'] = intval($row['xpReward']);
        $row['timeLimit'] = intval($row['timeLimit']);
        $quiz = $row;
        
        // Fetch questions for this quiz
        $sqlQuestions = "SELECT quizQuestionID, questionText, correctAnswer, explanation, marks 
                        FROM quizquestion 
                        WHERE quizID = ? 
                        ORDER BY quizQuestionID ASC";
        
        $stmtQuestions = $conn->prepare($sqlQuestions);
        $stmtQuestions->bind_param("s", $quizID);
        $stmtQuestions->execute();
        $resultQuestions = $stmtQuestions->get_result();
        
        $questions = [];
        while ($question = $resultQuestions->fetch_assoc()) {
            $questionID = $question['quizQuestionID'];
            
            // Fetch options for this question
            $sqlOptions = "SELECT optionID, optionLabel, optionText 
                          FROM quizoptions 
                          WHERE questionID = ? 
                          ORDER BY optionLabel ASC";
            
            $stmtOptions = $conn->prepare($sqlOptions);
            $stmtOptions->bind_param("s", $questionID);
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
                    'quizQuestionID' => $questionID
                ];
            }
            
            $question['options'] = $options;
            $question['id'] = $question['quizQuestionID']; // Add id field for frontend consistency
            $questions[] = $question;
            
            $stmtOptions->close();
        }
        
        $quiz['questions'] = $questions;
        $stmtQuestions->close();
        
        error_log('📤 Returning single quiz object with ' . count($questions) . ' questions');
        echo json_encode($quiz);
    } else {
        http_response_code(404);
        echo json_encode(['error' => 'Quiz not found']);
    }
    
    $stmt->close();
}

// Generate custom quiz ID
function generateCustomQuizID($conn) {
    $sql = "SELECT quizID FROM quiz ORDER BY quizID DESC LIMIT 1";
    $result = $conn->query($sql);
    
    $nextNumber = 1;
    if ($result && $row = $result->fetch_assoc()) {
        // Extract number from last ID (e.g., QUIZAA00001 -> 1)
        $lastID = $row['quizID'];
        $lastNumber = (int)substr($lastID, -5);
        $nextNumber = $lastNumber + 1;
    }
    
    // Format: QUIZAA00001
    return 'QUIZAA' . str_pad($nextNumber, 5, '0', STR_PAD_LEFT);
}

function generateCustomQuestionID($conn) {
    $sql = "SELECT quizQuestionID FROM quizquestion ORDER BY quizQuestionID DESC LIMIT 1";
    $result = $conn->query($sql);
    
    $nextNumber = 1;
    if ($result && $row = $result->fetch_assoc()) {
        // Extract number from last ID (e.g., QQUESAA0001 -> 1)
        $lastID = $row['quizQuestionID'];
        $lastNumber = (int)substr($lastID, -4);
        $nextNumber = $lastNumber + 1;
    }
    
    // Format: QQUESAA0001
    return 'QQUESAA' . str_pad($nextNumber, 4, '0', STR_PAD_LEFT);
}

function generateCustomOptionID($conn) {
    $sql = "SELECT optionID FROM quizoptions ORDER BY optionID DESC LIMIT 1";
    $result = $conn->query($sql);
    
    $nextNumber = 1;
    if ($result && $row = $result->fetch_assoc()) {
        // Extract number from last ID (e.g., QOPTAA00001 -> 1)
        $lastID = $row['optionID'];
        $lastNumber = (int)substr($lastID, -5);
        $nextNumber = $lastNumber + 1;
    }
    
    // Format: QOPTAA00001
    return 'QOPTAA' . str_pad($nextNumber, 5, '0', STR_PAD_LEFT);
}

function createQuiz($conn) {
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
        echo json_encode(['error' => 'Quiz title must be at least 3 characters']);
        return;
    }
    if (strlen($title) > 200) {
        http_response_code(400);
        echo json_encode(['error' => 'Quiz title must not exceed 200 characters']);
        return;
    }
    
    // Validate XP Reward
    $xpReward = intval($data['xpReward'] ?? 10);
    if ($xpReward < 1 || $xpReward > 1000) {
        http_response_code(400);
        echo json_encode(['error' => 'XP Reward must be between 1 and 1000']);
        return;
    }
    
    // Validate Time Limit
    $timeLimit = intval($data['timeLimit'] ?? 30);
    if ($timeLimit < 5 || $timeLimit > 300) {
        http_response_code(400);
        echo json_encode(['error' => 'Time Limit must be between 5 and 300 minutes']);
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
        http_response_code(401);
        echo json_encode(['error' => 'Admin authentication required']);
        return;
    }
    
    // Check for duplicate title
    $checkTitle = $conn->prepare("SELECT quizID FROM quiz WHERE LOWER(TRIM(title)) = LOWER(TRIM(?))");
    $checkTitle->bind_param("s", $title);
    $checkTitle->execute();
    $checkTitle->store_result();
    
    if ($checkTitle->num_rows > 0) {
        http_response_code(400);
        echo json_encode(['error' => 'Quiz title already exists']);
        $checkTitle->close();
        return;
    }
    $checkTitle->close();
    
    // Validate questions
    if (empty($data['questions']) || !is_array($data['questions'])) {
        http_response_code(400);
        echo json_encode(['error' => 'At least one question is required']);
        return;
    }
    
    // Check for duplicate question texts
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
    }
    
    // Start transaction
    $conn->begin_transaction();
    
    try {
        // Generate Quiz ID
        $quizID = generateCustomQuizID($conn);
        
        // Extract quiz data
        $title = $data['title'];
        $categoryID = $data['categoryID'];
        $difficultyLevel = $data['difficultyLevel'] ?? 'Beginner';
        $totalQuestions = count($data['questions']);
        $xpReward = intval($data['xpReward'] ?? 10);
        $timeLimit = intval($data['timeLimit'] ?? 30);
        
        // Insert into quiz table first
        $sqlQuiz = "INSERT INTO quiz (quizID, title, categoryID, difficultyLevel, totalQuestions, xpReward, timeLimit, adminID, isArchive) 
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0)";
        
        $stmtQuiz = $conn->prepare($sqlQuiz);
        // s=string, i=integer
        $stmtQuiz->bind_param("ssssiiis", $quizID, $title, $categoryID, $difficultyLevel, $totalQuestions, $xpReward, $timeLimit, $adminID);
        
        if (!$stmtQuiz->execute()) {
            throw new Exception('Failed to insert quiz: ' . $stmtQuiz->error);
        }
        $stmtQuiz->close();
        
        // Process each question
        $questionIDs = [];
        foreach ($data['questions'] as $question) {
            $questionID = generateCustomQuestionID($conn);
            $questionIDs[] = $questionID;
            
            $questionText = $question['questionText'] ?? '';
            $correctAnswer = $question['correctAnswer'] ?? '';
            $explanation = $question['explanation'] ?? '';
            $marks = $question['marks'] ?? 1;
            
            // Insert into quizquestion table
            $sqlQuestion = "INSERT INTO quizquestion (quizQuestionID, quizID, questionText, correctAnswer, explanation, marks) 
                            VALUES (?, ?, ?, ?, ?, ?)";
            
            $stmtQuestion = $conn->prepare($sqlQuestion);
            $stmtQuestion->bind_param("sssssi", $questionID, $quizID, $questionText, $correctAnswer, $explanation, $marks);
            
            if (!$stmtQuestion->execute()) {
                throw new Exception('Failed to insert question');
            }
            $stmtQuestion->close();
            
            // Insert options (only Multiple Choice)
            if (isset($question['options']) && is_array($question['options'])) {
                // Options is associative array {A: "text", B: "text", ...}
                $optionLabels = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J'];
                
                foreach ($optionLabels as $label) {
                    if (isset($question['options'][$label])) {
                        $optionID = generateCustomOptionID($conn);
                        $optionText = $question['options'][$label];
                        
                        // Check if this option is the correct answer
                        $isCorrect = ($label === $correctAnswer) ? 1 : 0;
                        
                        $sqlOption = "INSERT INTO quizoptions (optionID, questionID, optionLabel, optionText, isCorrect) 
                                      VALUES (?, ?, ?, ?, ?)";
                        
                        $stmtOption = $conn->prepare($sqlOption);
                        $stmtOption->bind_param("ssssi", $optionID, $questionID, $label, $optionText, $isCorrect);
                        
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
            'message' => 'Quiz, questions, and options created successfully',
            'quizID' => $quizID,
            'questionIDs' => $questionIDs
        ]);
    } catch (Exception $e) {
        // Rollback transaction on error
        $conn->rollback();
        http_response_code(500);
        echo json_encode(['error' => $e->getMessage()]);
    }
}

function updateQuiz($conn, $quizID) {
    $data = json_decode(file_get_contents('php://input'), true);
    
    // Log received data
    $receivedData = json_encode($data);
    error_log("=== RECEIVED DATA ===");
    error_log($receivedData);
    
    // If only isArchive is provided, do a simple archive/unarchive update
    if (isset($data['isArchive']) && !isset($data['title']) && !isset($data['difficultyLevel'])) {
        $isArchive = intval($data['isArchive']);
        
        error_log("=== SIMPLE ARCHIVE UPDATE ===");
        error_log("Quiz ID: " . $quizID);
        error_log("Is Archive: " . $isArchive);
        
        $sql = "UPDATE quiz SET isArchive = ? WHERE quizID = ?";
        
        $stmt = $conn->prepare($sql);
        $stmt->bind_param("is", $isArchive, $quizID);
        
        if ($stmt->execute()) {
            error_log("Affected rows: " . $stmt->affected_rows);
            
            if ($stmt->affected_rows > 0) {
                echo json_encode(['message' => 'Quiz updated successfully']);
            } else {
                http_response_code(404);
                echo json_encode(['error' => 'Quiz not found']);
            }
        } else {
            error_log("SQL Error: " . $stmt->error);
            http_response_code(500);
            echo json_encode(['error' => 'Failed to update quiz: ' . $stmt->error]);
        }
        
        $stmt->close();
    } else {
        // Full update
        if (!isset($data['title']) || !isset($data['categoryID'])) {
            http_response_code(400);
            echo json_encode(['error' => 'Title and category are required']);
            return;
        }
        
        // Validate title
        $title = trim($data['title']);
        if (strlen($title) < 3) {
            http_response_code(400);
            echo json_encode(['error' => 'Quiz title must be at least 3 characters']);
            return;
        }
        if (strlen($title) > 200) {
            http_response_code(400);
            echo json_encode(['error' => 'Quiz title must not exceed 200 characters']);
            return;
        }
        
        // Validate XP Reward
        $xpReward = intval($data['xpReward'] ?? 10);
        if ($xpReward < 1 || $xpReward > 1000) {
            http_response_code(400);
            echo json_encode(['error' => 'XP Reward must be between 1 and 1000']);
            return;
        }
        
        // Validate Time Limit
        $timeLimit = intval($data['timeLimit'] ?? 30);
        if ($timeLimit < 5 || $timeLimit > 300) {
            http_response_code(400);
            echo json_encode(['error' => 'Time Limit must be between 5 and 300 minutes']);
            return;
        }
        
        // Check for duplicate title (excluding current quiz)
        $checkTitle = $conn->prepare("SELECT quizID FROM quiz WHERE LOWER(TRIM(title)) = LOWER(TRIM(?)) AND quizID != ?");
        $checkTitle->bind_param("ss", $title, $quizID);
        $checkTitle->execute();
        $checkTitle->store_result();
        
        if ($checkTitle->num_rows > 0) {
            http_response_code(400);
            echo json_encode(['error' => 'Quiz title already exists']);
            $checkTitle->close();
            return;
        }
        $checkTitle->close();
        
        $categoryID = $data['categoryID'] ?? null;
        $difficultyLevel = $data['difficultyLevel'] ?? 'Beginner';
        $totalQuestions = intval($data['totalQuestions'] ?? 0);
        $adminID = $data['adminID'] ?? null;
        $isArchive = intval($data['isArchive'] ?? 0);
        
        // Log the values being updated
        error_log("=== UPDATE REQUEST ===");
        error_log("Quiz ID: " . $quizID);
        error_log("Title: " . $title);
        error_log("Category: " . $categoryID);
        error_log("Difficulty Level: " . $difficultyLevel);
        error_log("Total Questions: " . $totalQuestions);
        error_log("XP Reward: " . $xpReward);
        error_log("Time Limit: " . $timeLimit);
        error_log("Admin ID: " . $adminID);
        error_log("Is Archive: " . $isArchive);
        
        $sql = "UPDATE quiz 
                SET title = ?, categoryID = ?, difficultyLevel = ?, totalQuestions = ?, xpReward = ?, timeLimit = ?, adminID = ?, isArchive = ? 
                WHERE quizID = ?";
        
        $stmt = $conn->prepare($sql);
        // s=string, i=integer
        $stmt->bind_param("sssiiisis", $title, $categoryID, $difficultyLevel, $totalQuestions, $xpReward, $timeLimit, $adminID, $isArchive, $quizID);
        
        if ($stmt->execute()) {
            error_log("Affected rows: " . $stmt->affected_rows);
            // Check if quiz exists first
            $checkStmt = $conn->prepare("SELECT quizID FROM quiz WHERE quizID = ?");
            $checkStmt->bind_param("s", $quizID);
            $checkStmt->execute();
            $checkResult = $checkStmt->get_result();
            
            if ($checkResult->num_rows === 0) {
                http_response_code(404);
                echo json_encode(['error' => 'Quiz not found', 'quizID' => $quizID]);
            } else if ($stmt->affected_rows > 0) {
                echo json_encode(['message' => 'Quiz updated successfully']);
            } else {
                // No rows affected means data is identical - still success
                echo json_encode(['message' => 'Quiz updated successfully (no changes)']);
            }
            $checkStmt->close();
        } else {
            http_response_code(500);
            echo json_encode(['error' => 'Failed to update quiz: ' . $stmt->error]);
        }
        
        $stmt->close();
    }
}

$conn->close();
?>
