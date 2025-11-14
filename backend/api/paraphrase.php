<?php
header('Content-Type: application/json');
header('Access-Control-Allow-Origin: http://localhost:5173');
header('Access-Control-Allow-Methods: POST, OPTIONS');
header('Access-Control-Allow-Headers: Content-Type, Authorization');

if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
    http_response_code(200);
    exit();
}

require_once '../config.php';
require_once '../jwt.php';

// Enable error reporting for debugging (remove in production)
error_reporting(E_ALL);
ini_set('display_errors', 0);
ini_set('log_errors', 1);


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
        'error' => 'Unauthorized: Please log in to use the paraphrasing feature'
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

// Validate input
if (!isset($data['text']) || empty(trim($data['text']))) {
    http_response_code(400);
    echo json_encode([
        'success' => false,
        'error' => 'Text is required'
    ]);
    exit();
}

$text = trim($data['text']);

// Text Cortex API only supports 'voice_passive' mode for rewriting
$mode = 'voice_passive';

// Validate text length (Text Cortex handles up to 10,000 characters)
if (strlen($text) < 10) {
    http_response_code(400);
    echo json_encode([
        'success' => false,
        'error' => 'Text must be at least 10 characters long'
    ]);
    exit();
}

if (strlen($text) > 10000) {
    http_response_code(400);
    echo json_encode([
        'success' => false,
        'error' => 'Text must not exceed 10,000 characters'
    ]);
    exit();
}

// Text Cortex API configuration
$textCortexApiKey = defined('TEXTCORTEX_API_KEY') ? TEXTCORTEX_API_KEY : '';
$textCortexApiUrl = defined('TEXTCORTEX_API_URL') ? TEXTCORTEX_API_URL : 'https://api.textcortex.com/v1/texts/rewritings';

if (empty($textCortexApiKey)) {
    error_log("Text Cortex API: API key not configured");
    http_response_code(503);
    echo json_encode([
        'success' => false,
        'error' => 'Paraphrasing service is not configured. Please contact the administrator.'
    ]);
    exit();
}

// Prepare request data for Text Cortex API
// Use the mode selected by the user
$postData = [
    'text' => $text,
    'mode' => $mode
];

// Log the request for debugging
error_log("Text Cortex API Request URL: " . $textCortexApiUrl);
error_log("Text Cortex API Request Body: " . json_encode($postData));
error_log("Input text length: " . strlen($text));
error_log("Input text preview: " . substr($text, 0, 100) . "...");

// Initialize cURL to call Text Cortex API
$ch = curl_init();

curl_setopt_array($ch, [
    CURLOPT_URL => $textCortexApiUrl,
    CURLOPT_RETURNTRANSFER => true,
    CURLOPT_ENCODING => '',
    CURLOPT_MAXREDIRS => 10,
    CURLOPT_TIMEOUT => 60,
    CURLOPT_FOLLOWLOCATION => true,
    CURLOPT_HTTP_VERSION => CURL_HTTP_VERSION_1_1,
    CURLOPT_CUSTOMREQUEST => 'POST',
    CURLOPT_POSTFIELDS => json_encode($postData),
    CURLOPT_HTTPHEADER => [
        'Authorization: Bearer ' . $textCortexApiKey,
        'Content-Type: application/json'
    ],
]);

$response = curl_exec($ch);
$httpCode = curl_getinfo($ch, CURLINFO_HTTP_CODE);
$curlError = curl_error($ch);
curl_close($ch);

// Enhanced logging - log full response for debugging
error_log("Text Cortex API HTTP Code: " . $httpCode);
if ($curlError) {
    error_log("Text Cortex API cURL Error: " . $curlError);
}
error_log("Text Cortex API Response (first 1000 chars): " . substr($response, 0, 1000));

if ($curlError) {
    error_log("Text Cortex API Connection Error: " . $curlError);
    http_response_code(503);
    echo json_encode([
        'success' => false,
        'error' => 'Failed to connect to paraphrasing service. Please try again later.'
    ]);
    exit();
}

// Check if response is valid JSON
$responseData = json_decode($response, true);
$jsonError = json_last_error();

if ($jsonError !== JSON_ERROR_NONE) {
    error_log("Text Cortex API: JSON decode error ($jsonError): " . substr($response, 0, 500));
    http_response_code(500);
    echo json_encode([
        'success' => false,
        'error' => 'Invalid response from paraphrasing service.'
    ]);
    exit();
}

// Handle different HTTP status codes
if ($httpCode !== 200) {
    $errorMessage = 'Failed to paraphrase text. Please try again later.';
    
    // Log full error for debugging
    error_log("Text Cortex API Error (HTTP $httpCode): " . substr($response, 0, 1000));
    error_log("Response data: " . json_encode($responseData));
    
    if ($httpCode === 401 || $httpCode === 403) {
        $errorMessage = 'API authentication failed. Please contact the administrator.';
    } elseif ($httpCode === 429) {
        $errorMessage = 'Too many requests. Please wait a moment and try again.';
    } elseif ($httpCode === 400) {
        if (isset($responseData['message'])) {
            $errorMessage = $responseData['message'];
        } elseif (isset($responseData['error'])) {
            $errorMessage = $responseData['error'];
        } elseif (isset($responseData['data']['message'])) {
            $errorMessage = $responseData['data']['message'];
        } else {
            $errorMessage = 'Invalid request. The selected mode may not be supported. Please try "Rewrite" mode.';
        }
    } elseif (isset($responseData['message'])) {
        $errorMessage = $responseData['message'];
    } elseif (isset($responseData['error'])) {
        $errorMessage = $responseData['error'];
    } elseif (isset($responseData['data']['message'])) {
        $errorMessage = $responseData['data']['message'];
    }
    
    http_response_code($httpCode >= 500 ? 500 : $httpCode);
    echo json_encode([
        'success' => false,
        'error' => $errorMessage
    ]);
    exit();
}

// Extract paraphrased text from Text Cortex response
// Text Cortex returns: { data: { outputs: [{ text: '...' }] } }
$paraphrasedText = null;

// Log response structure for debugging
error_log("Text Cortex API Response Structure: " . json_encode($responseData, JSON_PRETTY_PRINT));

// Try different possible response structures
if (isset($responseData['data']['outputs']) && is_array($responseData['data']['outputs']) && count($responseData['data']['outputs']) > 0) {
    // Get the first output text
    $firstOutput = $responseData['data']['outputs'][0];
    
    // Handle different output formats
    if (isset($firstOutput['text'])) {
        $paraphrasedText = $firstOutput['text'];
    } elseif (is_string($firstOutput)) {
        $paraphrasedText = $firstOutput;
    } elseif (isset($firstOutput['output'])) {
        $paraphrasedText = $firstOutput['output'];
    }
} elseif (isset($responseData['data']['text'])) {
    // Alternative format: { data: { text: '...' } }
    $paraphrasedText = $responseData['data']['text'];
} elseif (isset($responseData['text'])) {
    // Format: { text: '...' }
    $paraphrasedText = $responseData['text'];
} elseif (isset($responseData['data']) && is_string($responseData['data'])) {
    // Format: { data: '...' }
    $paraphrasedText = $responseData['data'];
} elseif (isset($responseData['outputs']) && is_array($responseData['outputs']) && count($responseData['outputs']) > 0) {
    // Format: { outputs: [{ text: '...' }] }
    $firstOutput = $responseData['outputs'][0];
    if (isset($firstOutput['text'])) {
        $paraphrasedText = $firstOutput['text'];
    } elseif (is_string($firstOutput)) {
        $paraphrasedText = $firstOutput;
    }
}

if (!$paraphrasedText || empty(trim($paraphrasedText))) {
    error_log("Text Cortex API: No paraphrased text in response: " . json_encode($responseData));
    http_response_code(500);
    echo json_encode([
        'success' => false,
        'error' => 'No paraphrased text received from service. Response structure may have changed.'
    ]);
    exit();
}

// Check if the paraphrased text is the same as input (API didn't actually paraphrase)
$originalTrimmed = trim($text);
$paraphrasedTrimmed = trim($paraphrasedText);
$isIdentical = false;

// Normalize for comparison (case-insensitive, extra whitespace)
$originalNormalized = strtolower(preg_replace('/\s+/', ' ', $originalTrimmed));
$paraphrasedNormalized = strtolower(preg_replace('/\s+/', ' ', $paraphrasedTrimmed));

if ($originalNormalized === $paraphrasedNormalized || $originalTrimmed === $paraphrasedTrimmed) {
    error_log("Text Cortex API: WARNING - Output text is identical to input text");
    error_log("Original: " . substr($originalTrimmed, 0, 100));
    error_log("Paraphrased: " . substr($paraphrasedTrimmed, 0, 100));
    $isIdentical = true;
    
    // Possible reasons:
    // 1. API returned original text (may indicate API issue or unsupported parameters)
    // 2. Text is too simple/short to paraphrase
    // 3. API key limitations or quota issues
    // 4. Wrong endpoint or API format
}

echo json_encode([
    'success' => true,
    'originalText' => $text,
    'paraphrasedText' => trim($paraphrasedText),
    'warning' => $isIdentical ? 'The paraphrased text is identical to the original. This may indicate: (1) The text is too simple to paraphrase, (2) The API requires different parameters, (3) API key limitations. Please check server logs for details.' : null,
    'debug' => [
        'responseStructure' => array_keys($responseData ?? []),
        'httpCode' => $httpCode,
        'isIdentical' => $isIdentical
    ]
]);
?>

