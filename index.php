<?php
// Enable error reporting
error_reporting(E_ALL);
ini_set('display_errors', 1);

// Set CORS headers FIRST before any output
header('Access-Control-Allow-Origin: http://localhost:5173');
header('Access-Control-Allow-Methods: GET, POST, PUT, PATCH, DELETE, OPTIONS');
header('Access-Control-Allow-Headers: Content-Type, Authorization');
header('Access-Control-Allow-Credentials: true');
header('Content-Type: application/json');

// Handle OPTIONS preflight requests
if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
    http_response_code(200);
    exit();
}

// Get the API path from either REQUEST_URI or _path parameter
$request_path = isset($_GET['_path']) ? $_GET['_path'] : trim(parse_url($_SERVER['REQUEST_URI'], PHP_URL_PATH), '/');

error_log('=== INDEX.PHP PROXY ===');
error_log('REQUEST_URI: ' . $_SERVER['REQUEST_URI']);
error_log('_path param: ' . (isset($_GET['_path']) ? $_GET['_path'] : 'not set'));
error_log('Final request_path: ' . $request_path);

$path_parts = explode('/', $request_path);

// Remove empty parts
$path_parts = array_filter($path_parts, function($part) { return $part !== ''; });
$path_parts = array_values($path_parts); // Re-index array

error_log('Path parts: ' . json_encode($path_parts));

// The URL structure should be: api/{endpoint} or api/{endpoint}/{id}
// So path_parts should be: ['FYPs', 'api', 'categories', ...] or just ['api', 'categories', ...]

$api_path = null;

if (count($path_parts) >= 2 && $path_parts[0] === 'FYPs' && $path_parts[1] === 'api') {
    // Remove 'FYPs' and 'api' from the path
    $api_path = array_slice($path_parts, 2);
} elseif (count($path_parts) >= 1 && $path_parts[0] === 'api') {
    // Remove 'api' from the path
    $api_path = array_slice($path_parts, 1);
}

if (!$api_path || count($api_path) === 0) {
    http_response_code(400);
    echo json_encode(['error' => 'Invalid API path']);
    error_log('Invalid API path. Path parts: ' . json_encode($path_parts));
    exit();
}

$api_endpoint = $api_path[0]; // First part: categories, exercises, etc.

error_log('API endpoint: ' . $api_endpoint);
error_log('API path: ' . json_encode($api_path));

// Construct the path to the backend API file
$backend_file = __DIR__ . '/backend/api/' . $api_endpoint . '.php';

error_log('Backend file: ' . $backend_file);

// Check if file exists
if (!file_exists($backend_file)) {
    http_response_code(404);
    echo json_encode(['error' => 'API endpoint not found: ' . $api_endpoint . ' (file: ' . $backend_file . ')']);
    error_log('Backend file not found: ' . $backend_file);
    exit();
}

// Reconstruct the REQUEST_URI to simulate a direct call to the backend file
// This preserves any path parameters like /exercises/EXERAA00001
$_SERVER['REQUEST_URI'] = '/FYPs/backend/api/' . implode('/', $api_path);
$_SERVER['REQUEST_PATH'] = $_SERVER['REQUEST_URI'];

error_log('New REQUEST_URI: ' . $_SERVER['REQUEST_URI']);

// Include and execute the backend API file
require_once $backend_file;
?>
