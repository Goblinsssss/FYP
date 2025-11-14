<?php

class PDFReceiptService {
    /**
     * Generate payment receipt as PDF and return file path
     */
    public static function generatePaymentReceipt($paymentData, $userData) {
        try {
            // Create a temporary PDF file
            $fileName = 'receipt-' . $paymentData['paymentID'] . '-' . time() . '.txt';
            $filePath = sys_get_temp_dir() . DIRECTORY_SEPARATOR . $fileName;
            
            // Generate simple text receipt (fallback for localhost without PDF libraries)
            return self::createTextReceipt($paymentData, $userData, $filePath);
            
        } catch (Exception $e) {
            error_log('Receipt generation error: ' . $e->getMessage());
            return null;
        }
    }
    
    /**
     * Generate HTML content for the receipt
     */
    private static function getReceiptHTML($paymentData, $userData) {
        $paymentDate = date('M d, Y H:i', strtotime($paymentData['createdAt']));
        $amount = number_format($paymentData['amount'], 2);
        $currency = strtoupper($paymentData['currency']);
        
        return "
        <!DOCTYPE html>
        <html>
        <head>
            <meta charset='UTF-8'>
            <style>
                body { font-family: Arial, sans-serif; line-height: 1.6; color: #333; }
                .receipt-container { max-width: 800px; margin: 0 auto; padding: 20px; background: white; }
                .header { background: linear-gradient(135deg, #1e3c72 0%, #2a5298 100%); color: white; padding: 30px; border-radius: 8px; text-align: center; margin-bottom: 30px; }
                .header h1 { margin: 0; font-size: 28px; }
                .header p { margin: 8px 0 0 0; font-size: 14px; opacity: 0.9; }
                .details { margin: 20px 0; }
                .detail-row { display: flex; justify-content: space-between; padding: 12px 0; border-bottom: 1px solid #e5e7eb; font-size: 14px; }
                .detail-label { font-weight: 600; color: #1e3c72; min-width: 150px; }
                .detail-value { text-align: right; color: #333; font-weight: 500; }
                .amount-highlight { color: #10b981; font-size: 16px; }
                .footer { text-align: center; padding-top: 20px; border-top: 2px solid #e5e7eb; margin-top: 30px; }
                .footer p { margin: 8px 0; font-size: 12px; color: #64748b; }
            </style>
        </head>
        <body>
            <div class='receipt-container'>
                <div class='header'>
                    <h1>PAYMENT RECEIPT</h1>
                    <p>Transaction Confirmation</p>
                </div>
                
                <div class='details'>
                    <div class='detail-row'>
                        <span class='detail-label'>Payment ID:</span>
                        <span class='detail-value'>{$paymentData['paymentID']}</span>
                    </div>
                    <div class='detail-row'>
                        <span class='detail-label'>Date:</span>
                        <span class='detail-value'>{$paymentDate}</span>
                    </div>
                    <div class='detail-row'>
                        <span class='detail-label'>Customer:</span>
                        <span class='detail-value'>{$userData['name']}</span>
                    </div>
                    <div class='detail-row'>
                        <span class='detail-label'>Product:</span>
                        <span class='detail-value'>{$paymentData['productName']}</span>
                    </div>
                    <div class='detail-row'>
                        <span class='detail-label'>Amount:</span>
                        <span class='detail-value amount-highlight'>{$currency} {$amount}</span>
                    </div>
                    <div class='detail-row'>
                        <span class='detail-label'>Payment Method:</span>
                        <span class='detail-value'>{$paymentData['paymentMethod']}</span>
                    </div>
                    <div class='detail-row'>
                        <span class='detail-label'>Status:</span>
                        <span class='detail-value'><strong>{$paymentData['status']}</strong></span>
                    </div>
                </div>
                
                <div class='footer'>
                    <p><strong>Thank you for your purchase!</strong></p>
                    <p>For support, please contact us at support@ourgrammar.com</p>
                    <p>Generated: " . date('Y-m-d H:i:s') . "</p>
                </div>
            </div>
        </body>
        </html>";
    }
    
    
    /**
     * Create simple text receipt as alternative to PDF
     */
    private static function createTextReceipt($paymentData, $userData, $filePath) {
        try {
            $content = "==============================================\n";
            $content .= "           PAYMENT RECEIPT\n";
            $content .= "==============================================\n\n";
            $content .= "Payment ID:    " . $paymentData['paymentID'] . "\n";
            $content .= "Date:          " . date('M d, Y H:i', strtotime($paymentData['createdAt'])) . "\n";
            $content .= "Customer:      " . $userData['name'] . "\n";
            $content .= "Email:         " . $userData['email'] . "\n";
            $content .= "Product:       " . $paymentData['productName'] . "\n";
            $content .= "Amount:        " . strtoupper($paymentData['currency']) . " " . number_format($paymentData['amount'], 2) . "\n";
            $content .= "Payment Method: " . $paymentData['paymentMethod'] . "\n";
            $content .= "Status:        " . $paymentData['status'] . "\n";
            $content .= "\n==============================================\n";
            $content .= "Thank you for your purchase!\n";
            $content .= "For support: support@ourgrammar.com\n";
            $content .= "==============================================\n";
            
            file_put_contents($filePath, $content);
            
            error_log('Created receipt file at: ' . $filePath);
            return $filePath;
            
        } catch (Exception $e) {
            error_log('Failed to create receipt: ' . $e->getMessage());
            return null;
        }
    }
}
