<?php

// Load composer autoloader for PHPMailer and TCPDF
if (file_exists(__DIR__ . '/../vendor/autoload.php')) {
    require_once __DIR__ . '/../vendor/autoload.php';
}

class MailService {
    private $fromEmail;
    private $fromName;
    private $useSMTP;

    public function __construct() {
        $this->fromEmail = defined('SMTP_FROM_EMAIL') ? SMTP_FROM_EMAIL : 'noreply@ourgrammar.com';
        $this->fromName = defined('SMTP_FROM_NAME') ? SMTP_FROM_NAME : 'Our Grammar';
        
        // Determine if we should use SMTP (check if PHPMailer is available)
        $this->useSMTP = class_exists('\PHPMailer\PHPMailer\PHPMailer') && 
                         defined('SMTP_HOST') && 
                         defined('SMTP_USERNAME') && 
                         defined('SMTP_PASSWORD');
    }

    /**
     * Send payment confirmation email with receipt attachment
     */
    public function sendPaymentConfirmation($toEmail, $toName, $planName, $amount, $currency, $transactionID, $paymentMethod, $paymentData = null, $userData = null) {
        try {
            // Prevent duplicate emails within 10 seconds (protection against double API calls)
            $cacheKey = 'email_sent_' . $transactionID;
            $cacheFile = sys_get_temp_dir() . '/' . $cacheKey;
            
            if (file_exists($cacheFile)) {
                $lastSent = file_get_contents($cacheFile);
                if ((time() - (int)$lastSent) < 10) {
                    error_log('Email already sent for transaction ' . $transactionID . ' within last 10 seconds, skipping');
                    return true;
                }
            }
            
            // Mark as sent
            file_put_contents($cacheFile, time());
            
            $subject = "Payment Confirmation - Subscription Activated";
            
            // Convert currency code to symbol
            $currencyDisplay = $this->getCurrencySymbol($currency);

            $htmlContent = $this->getPaymentConfirmationTemplate(
                $toName,
                $planName,
                $amount,
                $currencyDisplay,
                $transactionID,
                $paymentMethod
            );

            // Try to generate receipt PDF if payment data provided
            $receiptFile = null;
            if ($paymentData && $userData) {
                $receiptFile = $this->generateReceiptPDF($paymentData, $userData);
            }

            $result = $this->send($toEmail, $toName, $subject, $htmlContent, $receiptFile);
            
            // Clean up PDF file after sending
            if ($receiptFile && file_exists($receiptFile)) {
                @unlink($receiptFile);
            }
            
            return $result;

        } catch (Exception $e) {
            error_log('Mail error: ' . $e->getMessage());
            return false;
        }
    }

    /**
     * Send welcome email
     */
    public function sendWelcomeEmail($toEmail, $toName, $planName) {
        try {
            $subject = "Welcome to Our Grammar! ðŸŽ‰";

            $htmlContent = $this->getWelcomeTemplate($toName, $planName);

            return $this->send($toEmail, $toName, $subject, $htmlContent);

        } catch (Exception $e) {
            error_log('Mail error: ' . $e->getMessage());
            return false;
        }
    }

    /**
     * Send email via SMTP or fallback to mail()
     */
    private function send($toEmail, $toName, $subject, $htmlContent, $attachmentPath = null) {
        try {
            if ($this->useSMTP && $this->sendViaSMTP($toEmail, $toName, $subject, $htmlContent, $attachmentPath)) {
                return true;
            }
            
            // Fallback to PHP mail() function
            return $this->sendViaPhpMail($toEmail, $toName, $subject, $htmlContent);

        } catch (Exception $e) {
            error_log('Mail send error: ' . $e->getMessage());
            return false;
        }
    }

    /**
     * Send email via SMTP using PHPMailer
     */
    private function sendViaSMTP($toEmail, $toName, $subject, $htmlContent, $attachmentPath = null) {
        try {
            if (!class_exists('\PHPMailer\PHPMailer\PHPMailer')) {
                error_log('PHPMailer not available, falling back to PHP mail()');
                return false;
            }

            // Create PHPMailer instance using fully qualified name
            $PHPMailerClass = '\PHPMailer\PHPMailer\PHPMailer';
            $mail = new $PHPMailerClass(true);
            
            // SMTP configuration
            $mail->isSMTP();
            $mail->Host = SMTP_HOST;
            $mail->SMTPAuth = true;
            $mail->Username = SMTP_USERNAME;
            $mail->Password = SMTP_PASSWORD;
            
            // Use STARTTLS encryption
            $mail->SMTPSecure = 'tls';
            $mail->Port = SMTP_PORT;

            // From and To
            $mail->setFrom($this->fromEmail, $this->fromName);
            $mail->addAddress($toEmail, $toName);
            $mail->addReplyTo($this->fromEmail, $this->fromName);

            // Content
            $mail->isHTML(true);
            $mail->Subject = $subject;
            $mail->Body = $htmlContent;
            $mail->AltBody = strip_tags($htmlContent);

            // Add attachment if provided
            if ($attachmentPath && file_exists($attachmentPath)) {
                $mail->addAttachment($attachmentPath, 'payment-receipt.' . pathinfo($attachmentPath, PATHINFO_EXTENSION));
            }

            if ($mail->send()) {
                error_log('Email sent successfully via SMTP to: ' . $toEmail);
                
                // Clean up attachment file if it was generated
                if ($attachmentPath && file_exists($attachmentPath)) {
                    @unlink($attachmentPath);
                }
                
                return true;
            } else {
                error_log('Failed to send email via SMTP: ' . $mail->ErrorInfo);
                return false;
            }

        } catch (Exception $e) {
            error_log('SMTP send error: ' . $e->getMessage());
            return false;
        }
    }

    /**
     * Fallback: Send email via PHP mail() function
     */
    private function sendViaPhpMail($toEmail, $toName, $subject, $htmlContent) {
        try {
            // Set headers for HTML email
            $headers = "MIME-Version: 1.0\r\n";
            $headers .= "Content-type: text/html; charset=UTF-8\r\n";
            $headers .= "From: {$this->fromName} <{$this->fromEmail}>\r\n";
            $headers .= "Reply-To: {$this->fromEmail}\r\n";
            $headers .= "X-Mailer: PHP/" . phpversion();

            // Send email - suppress warnings if mail server not configured
            @$result = mail($toEmail, $subject, $htmlContent, $headers);

            if ($result) {
                error_log('Email sent successfully via PHP mail() to: ' . $toEmail);
            } else {
                error_log('Failed to send email via PHP mail() to: ' . $toEmail . ' (mail server not configured on this server)');
                error_log('To enable email: Configure SMTP settings in config.php with Gmail or other SMTP provider');
            }

            return $result;

        } catch (Exception $e) {
            error_log('Mail send error: ' . $e->getMessage());
            return false;
        }
    }

    /**
     * Convert currency code to symbol
     */
    private function getCurrencySymbol($currency) {
        $currencyMap = [
            'MYR' => 'RM',
            'myr' => 'RM',
            'USD' => '$',
            'usd' => '$',
            'SGD' => 'S$',
            'sgd' => 'S$',
            'GBP' => 'Â£',
            'gbp' => 'Â£',
            'EUR' => 'â‚¬',
            'eur' => 'â‚¬',
        ];
        
        return isset($currencyMap[$currency]) ? $currencyMap[$currency] : strtoupper($currency);
    }

    /**
     * Generate PDF receipt file for attachment
     */
    private function generateReceiptPDF($paymentData, $userData) {
        try {
            // 1) Try wkhtmltopdf for pixel-perfect HTML/CSS rendering
            $wkhtmlHtml = $this->getReceiptHTMLForWkhtml($paymentData, $userData);
            $wkHtmlPdf = $this->generatePDFWithWkhtmltopdf($wkhtmlHtml, $paymentData);
            if ($wkHtmlPdf && file_exists($wkHtmlPdf) && filesize($wkHtmlPdf) > 0) {
                error_log('PDF generated with wkhtmltopdf: ' . $wkHtmlPdf);
                return $wkHtmlPdf;
            }

            // 2) Fallback to TCPDF (table-based layout)
            $tcpdfHtml = $this->getReceiptHTML($paymentData, $userData);
            $tcpdfPdf = $this->generatePDFWithTCPDF($tcpdfHtml, $paymentData);
            if ($tcpdfPdf && file_exists($tcpdfPdf) && filesize($tcpdfPdf) > 0) {
                error_log('PDF generated with TCPDF: ' . $tcpdfPdf);
                return $tcpdfPdf;
            }

            // 3) Final fallback: plain text
            error_log('Both wkhtmltopdf and TCPDF failed, generating text receipt');
            return $this->generateTextReceipt($paymentData, $userData);

        } catch (Exception $e) {
            error_log('PDF generation error: ' . $e->getMessage());
            return $this->generateTextReceipt($paymentData, $userData);
        }
    }

    /**
     * Generate PDF with TCPDF if available
     */
    private function generatePDFWithTCPDF($html, $paymentData) {
        try {
            // Try to use TCPDF
            if (!class_exists('TCPDF')) {
                error_log('TCPDF class not found, falling back to text');
                return $this->generateTextReceipt($paymentData, []);
            }
            
            // Create new PDF document
            $pdf = new \TCPDF('P', 'mm', 'A4', true, 'UTF-8', false);
            
            // Set document information
            $pdf->SetCreator('Our Grammar');
            $pdf->SetAuthor('Our Grammar');
            $pdf->SetTitle('Payment Receipt - ' . $paymentData['paymentID']);
            $pdf->SetSubject('Payment Receipt');
            
            // Remove default header/footer
            $pdf->setPrintHeader(false);
            $pdf->setPrintFooter(false);
            
            // Set margins
            $pdf->SetMargins(10, 10, 10);
            $pdf->SetAutoPageBreak(true, 10);
            
            // Add a page
            $pdf->AddPage();
            
            // Set font
            $pdf->SetFont('helvetica', '', 10);
            
            // Write HTML content
            $pdf->writeHTML($html, true, false, true, false, '');
            
            // Generate filename
            $filename = sys_get_temp_dir() . '/receipt_' . $paymentData['paymentID'] . '_' . time() . '.pdf';
            
            // Output PDF to file
            $pdf->Output($filename, 'F');
            
            error_log('Successfully generated PDF receipt: ' . $filename);
            return $filename;
            
        } catch (Exception $e) {
            error_log('TCPDF error: ' . $e->getMessage() . ' - Trace: ' . $e->getTraceAsString());
            return $this->generateTextReceipt($paymentData, []);
        }
    }

        /**
         * Generate PDF using wkhtmltopdf (preferred for exact HTML/CSS rendering)
         */
        private function generatePDFWithWkhtmltopdf($html, $paymentData) {
                try {
                        $binary = $this->findWkhtmltopdfBinary();
                        if (!$binary) {
                                error_log('wkhtmltopdf binary not found');
                                return null;
                        }

                        // Write HTML to a temporary file
                        $tmpDir = sys_get_temp_dir();
                        $htmlFile = $tmpDir . DIRECTORY_SEPARATOR . 'receipt_' . $paymentData['paymentID'] . '_' . time() . '.html';
                        $pdfFile  = $tmpDir . DIRECTORY_SEPARATOR . 'receipt_' . $paymentData['paymentID'] . '_' . time() . '.pdf';

                        file_put_contents($htmlFile, $html);

                        // Build command
                        $cmd = '"' . $binary . '"'
                                . ' --enable-local-file-access'
                                . ' --page-size A4'
                                . ' --margin-top 10mm --margin-right 10mm --margin-bottom 10mm --margin-left 10mm'
                                . ' --dpi 150 --print-media-type --quiet '
                                . ' ' . '"' . $htmlFile . '"' . ' ' . '"' . $pdfFile . '"';

                        $exitCode = $this->runCommand($cmd);
                        // Clean up HTML regardless
                        @unlink($htmlFile);

                        if ($exitCode === 0 && file_exists($pdfFile) && filesize($pdfFile) > 0) {
                                return $pdfFile;
                        }
                        error_log('wkhtmltopdf failed with code ' . $exitCode);
                        @unlink($pdfFile);
                        return null;
                } catch (Exception $e) {
                        error_log('wkhtmltopdf error: ' . $e->getMessage());
                        return null;
                }
        }

        private function findWkhtmltopdfBinary() {
                // Allow config constant or env var override
                if (defined('WKHTMLTOPDF_PATH') && WKHTMLTOPDF_PATH) {
                        if (file_exists(WKHTMLTOPDF_PATH)) return WKHTMLTOPDF_PATH;
                }
                $env = getenv('WKHTMLTOPDF_PATH');
                if ($env && file_exists($env)) return $env;

                // Common Windows install locations
                $candidates = [
                        'C:\\Program Files\\wkhtmltopdf\\bin\\wkhtmltopdf.exe',
                        'C:\\Program Files (x86)\\wkhtmltopdf\\bin\\wkhtmltopdf.exe',
                        'C:\\wkhtmltopdf\\bin\\wkhtmltopdf.exe',
                ];
                foreach ($candidates as $path) {
                        if (file_exists($path)) return $path;
                }

                // Fallback to PATH
                $which = strtoupper(substr(PHP_OS, 0, 3)) === 'WIN' ? 'where wkhtmltopdf' : 'which wkhtmltopdf';
                $code = $this->runCommand($which, $out);
                if ($code === 0 && !empty($out)) {
                        $first = trim(explode(PHP_EOL, $out)[0]);
                        if ($first && file_exists($first)) return $first;
                }
                return null;
        }

        private function runCommand($cmd, &$output = null) {
                $output = '';
                // Prefer proc_open for better control
                if (function_exists('proc_open')) {
                        $descriptors = [0 => ['pipe', 'r'], 1 => ['pipe', 'w'], 2 => ['pipe', 'w']];
                        $process = proc_open($cmd, $descriptors, $pipes);
                        if (is_resource($process)) {
                                fclose($pipes[0]);
                                $stdout = stream_get_contents($pipes[1]); fclose($pipes[1]);
                                $stderr = stream_get_contents($pipes[2]); fclose($pipes[2]);
                                $status = proc_close($process);
                                $output = trim($stdout ?: $stderr);
                                return $status;
                        }
                }
                // Fallback to exec
                if (function_exists('exec')) {
                        $out = []; $status = 1; exec($cmd, $out, $status);
                        $output = trim(implode(PHP_EOL, $out));
                        return $status;
                }
                return 1; // cannot execute
        }

        /**
         * HTML optimized for wkhtmltopdf (exact copy of PaymentHistory frontend with gradient)
         */
        private function getReceiptHTMLForWkhtml($paymentData, $userData) {
                $currencySymbol = $this->getCurrencySymbol($paymentData['currency']);
                $amount = number_format($paymentData['amount'], 2);
                $date = date('M j, Y, g:i A', strtotime($paymentData['createdAt']));
                $method = ($paymentData['paymentMethod'] === 'card') ? 'Credit Card' : (($paymentData['walletType'] ?? 'E-Wallet') . ' (E-Wallet)');

                $unlock = '';
                if (!empty($paymentData['unlockTier'])) {
                        $unlock = "
                        <div style=\"display: flex; justify-content: space-between; padding: 12px 0; font-size: 14px;\">
                            <span style=\"font-weight: 600; color: #1e3c72; min-width: 150px;\">Unlocks Tier:</span>
                            <span style=\"text-align: right; color: #333; font-weight: 500;\">{$paymentData['unlockTier']}</span>
                        </div>";
                }

                $generated = date('n/j/Y, g:i:s A');

                return "<!DOCTYPE html>
                <html>
                <head>
                    <meta charset=\"UTF-8\" />
                </head>
                <body style=\"margin: 0; padding: 0;\">
                    <div style=\"padding: 20px; font-family: Arial, sans-serif; max-width: 800px; width: 100%;\">
                        <div style=\"background: linear-gradient(135deg, #1e3c72 0%, #2a5298 100%); color: white; padding: 30px; border-radius: 8px; margin-bottom: 30px; text-align: center;\">
                            <h1 style=\"margin: 0; font-size: 28px; letter-spacing: 1px;\">PAYMENT RECEIPT</h1>
                            <p style=\"margin: 8px 0 0 0; font-size: 14px; opacity: 0.9;\">Transaction Confirmation</p>
                        </div>

                        <div style=\"margin-bottom: 30px;\">
                            <div style=\"display: flex; justify-content: space-between; padding: 12px 0; border-bottom: 1px solid #e5e7eb; font-size: 14px;\">
                                <span style=\"font-weight: 600; color: #1e3c72; min-width: 150px;\">Payment ID:</span>
                                <span style=\"text-align: right; color: #333; font-weight: 500;\">{$paymentData['paymentID']}</span>
                            </div>
                            <div style=\"display: flex; justify-content: space-between; padding: 12px 0; border-bottom: 1px solid #e5e7eb; font-size: 14px;\">
                                <span style=\"font-weight: 600; color: #1e3c72; min-width: 150px;\">Date:</span>
                                <span style=\"text-align: right; color: #333; font-weight: 500;\">{$date}</span>
                            </div>
                            <div style=\"display: flex; justify-content: space-between; padding: 12px 0; border-bottom: 1px solid #e5e7eb; font-size: 14px;\">
                                <span style=\"font-weight: 600; color: #1e3c72; min-width: 150px;\">Product:</span>
                                <span style=\"text-align: right; color: #333; font-weight: 500;\">{$paymentData['productName']}</span>
                            </div>
                            <div style=\"display: flex; justify-content: space-between; padding: 12px 0; border-bottom: 1px solid #e5e7eb; font-size: 14px;\">
                                <span style=\"font-weight: 600; color: #1e3c72; min-width: 150px;\">Amount:</span>
                                <span style=\"text-align: right; color: #333; font-weight: 500;\"><strong>{$currencySymbol} {$amount}</strong></span>
                            </div>
                            <div style=\"display: flex; justify-content: space-between; padding: 12px 0; border-bottom: 1px solid #e5e7eb; font-size: 14px;\">
                                <span style=\"font-weight: 600; color: #1e3c72; min-width: 150px;\">Payment Method:</span>
                                <span style=\"text-align: right; color: #333; font-weight: 500;\">{$method}</span>
                            </div>
                            <div style=\"display: flex; justify-content: space-between; padding: 12px 0; border-bottom: 1px solid #e5e7eb; font-size: 14px;\">
                                <span style=\"font-weight: 600; color: #1e3c72; min-width: 150px;\">Status:</span>
                                <span style=\"text-align: right; color: #333; font-weight: 500;\"><strong>{$paymentData['status']}</strong></span>
                            </div>
                            {$unlock}
                        </div>

                        <div style=\"text-align: center; padding-top: 20px; border-top: 2px solid #e5e7eb; margin-top: 30px;\">
                            <p style=\"margin: 8px 0; font-size: 16px; font-weight: 600; color: #1e3c72; margin-bottom: 10px;\">Thank you for your purchase!</p>
                            <p style=\"margin: 8px 0; font-size: 13px; color: #64748b;\">For support, please contact our team at admin@ourgrammar.com</p>
                            <p style=\"margin: 8px 0; font-size: 12px; color: #64748b; margin-top: 15px;\">Generated: {$generated}</p>
                        </div>
                    </div>
                </body>
                </html>";
        }

    /**
     * Generate text receipt as fallback
     */
    private function generateTextReceipt($paymentData, $userData) {
        try {
            $content = "==============================================\n";
            $content .= "           PAYMENT RECEIPT\n";
            $content .= "==============================================\n\n";
            $content .= "Payment ID:    " . $paymentData['paymentID'] . "\n";
            $content .= "Date:          " . date('M d, Y H:i', strtotime($paymentData['createdAt'])) . "\n";
            $content .= "Product:       " . $paymentData['productName'] . "\n";
            $content .= "Amount:        " . $paymentData['currency'] . " " . number_format($paymentData['amount'], 2) . "\n";
            $content .= "Payment Method: " . $paymentData['paymentMethod'] . "\n";
            $content .= "Status:        " . $paymentData['status'] . "\n";
            $content .= "\n==============================================\n";
            $content .= "Thank you for your purchase!\n";
            $content .= "==============================================\n";
            
            $filename = sys_get_temp_dir() . '/receipt_' . $paymentData['paymentID'] . '_' . time() . '.txt';
            file_put_contents($filename, $content);
            
            error_log('Generated text receipt: ' . $filename);
            return $filename;
            
        } catch (Exception $e) {
            error_log('Text receipt error: ' . $e->getMessage());
            return null;
        }
    }

    /**
     * Get receipt HTML for PDF generation (TCPDF-optimized, exact match to PaymentHistory frontend)
     */
        private function getReceiptHTML($paymentData, $userData) {
                $currencySymbol = $this->getCurrencySymbol($paymentData['currency']);
                $date = date('M j, Y, g:i A', strtotime($paymentData['createdAt']));
                $amount = number_format($paymentData['amount'], 2);
                $paymentMethodDisplay = $paymentData['paymentMethod'] === 'card' ? 'Credit Card' : (($paymentData['walletType'] ?? 'E-Wallet') . ' (E-Wallet)');

                $unlockTierRow = '';
                if (!empty($paymentData['unlockTier'])) {
                        $unlockTierRow = '
                            <tr style="border-bottom:1px solid #e5e7eb;">
                                <td style="font-weight:bold; color:#1e3c72; padding:8px 0;">Unlocks Tier:</td>
                                <td style="text-align:right; color:#333333; padding:8px 0;">' . $paymentData['unlockTier'] . '</td>
                            </tr>';
                }

                $generated = date('n/j/Y, g:i:s A');

                // TCPDF-compatible HTML - use tables for everything, bgcolor instead of background-color
                return '
                <table cellpadding="0" cellspacing="0" border="0" style="width:100%;">
                    <!-- Header -->
                    <tr>
                        <td bgcolor="#1e3c72" style="padding:30px; text-align:center;">
                            <h1 style="margin:0; font-size:28px; color:#ffffff; letter-spacing:1px;">PAYMENT RECEIPT</h1>
                            <p style="margin:8px 0 0 0; font-size:14px; color:#ffffff;">Transaction Confirmation</p>
                        </td>
                    </tr>
                    
                    <!-- Spacer -->
                    <tr><td style="padding:15px;"></td></tr>
                    
                    <!-- Details Table -->
                    <tr>
                        <td style="padding:0 20px;">
                            <table cellpadding="0" cellspacing="0" border="0" style="width:100%; border-collapse:collapse;">
                                <tr style="border-bottom:1px solid #e5e7eb;">
                                    <td style="font-weight:bold; color:#1e3c72; padding:8px 0; width:40%;">Payment ID:</td>
                                    <td style="text-align:right; color:#333333; padding:8px 0;">' . $paymentData['paymentID'] . '</td>
                                </tr>
                                <tr style="border-bottom:1px solid #e5e7eb;">
                                    <td style="font-weight:bold; color:#1e3c72; padding:8px 0;">Date:</td>
                                    <td style="text-align:right; color:#333333; padding:8px 0;">' . $date . '</td>
                                </tr>
                                <tr style="border-bottom:1px solid #e5e7eb;">
                                    <td style="font-weight:bold; color:#1e3c72; padding:8px 0;">Product:</td>
                                    <td style="text-align:right; color:#333333; padding:8px 0;">' . $paymentData['productName'] . '</td>
                                </tr>
                                <tr style="border-bottom:1px solid #e5e7eb;">
                                    <td style="font-weight:bold; color:#1e3c72; padding:8px 0;">Amount:</td>
                                    <td style="text-align:right; color:#333333; padding:8px 0;"><b>' . $currencySymbol . ' ' . $amount . '</b></td>
                                </tr>
                                <tr style="border-bottom:1px solid #e5e7eb;">
                                    <td style="font-weight:bold; color:#1e3c72; padding:8px 0;">Payment Method:</td>
                                    <td style="text-align:right; color:#333333; padding:8px 0;">' . $paymentMethodDisplay . '</td>
                                </tr>
                                <tr style="border-bottom:1px solid #e5e7eb;">
                                    <td style="font-weight:bold; color:#1e3c72; padding:8px 0;">Status:</td>
                                    <td style="text-align:right; color:#333333; padding:8px 0;"><b>' . $paymentData['status'] . '</b></td>
                                </tr>
                                ' . $unlockTierRow . '
                            </table>
                        </td>
                    </tr>
                    
                    <!-- Spacer -->
                    <tr><td style="padding:15px;"></td></tr>
                    
                    <!-- Footer -->
                    <tr>
                        <td style="padding:20px; border-top:2px solid #e5e7eb; text-align:center;">
                            <p style="margin:8px 0; font-size:16px; font-weight:bold; color:#1e3c72;">Thank you for your purchase!</p>
                            <p style="margin:8px 0; font-size:13px; color:#64748b;">For support, please contact our team at admin@ourgrammar.com</p>
                            <p style="margin:15px 0 8px 0; font-size:12px; color:#64748b;">Generated: ' . $generated . '</p>
                        </td>
                    </tr>
                </table>';
        }

    /**
     * Payment confirmation email template
     */
    private function getPaymentConfirmationTemplate($name, $planName, $amount, $currency, $transactionID, $paymentMethod) {
        $date = date('Y-m-d H:i:s');
        
        return "
        <!DOCTYPE html>
        <html>
        <head>
            <meta charset='UTF-8'>
            <style>
                body {
                    font-family: Arial, sans-serif;
                    background-color: #f5f5f5;
                    margin: 0;
                    padding: 20px;
                }
                .email-container {
                    background-color: white;
                    max-width: 600px;
                    margin: 0 auto;
                    border-radius: 10px;
                    box-shadow: 0 2px 10px rgba(0,0,0,0.1);
                    overflow: hidden;
                }
                .header {
                    background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
                    color: white;
                    padding: 30px;
                    text-align: center;
                }
                .header h1 {
                    margin: 0;
                    font-size: 28px;
                }
                .content {
                    padding: 30px;
                }
                .content h2 {
                    color: #333;
                    margin-top: 0;
                }
                .confirmation-box {
                    background-color: #f0f4ff;
                    border-left: 4px solid #667eea;
                    padding: 15px;
                    margin: 20px 0;
                    border-radius: 5px;
                }
                .detail-row {
                    display: flex;
                    justify-content: space-between;
                    padding: 10px 0;
                    border-bottom: 1px solid #eee;
                }
                .detail-label {
                    font-weight: bold;
                    color: #666;
                }
                .detail-value {
                    color: #333;
                }
                .amount {
                    font-size: 24px;
                    color: #667eea;
                    font-weight: bold;
                }
                .footer {
                    background-color: #f9f9f9;
                    padding: 20px;
                    text-align: center;
                    font-size: 12px;
                    color: #666;
                    border-top: 1px solid #eee;
                }
                .cta-button {
                    background-color: #667eea;
                    color: white;
                    padding: 12px 30px;
                    text-decoration: none;
                    border-radius: 5px;
                    display: inline-block;
                    margin: 20px 0;
                }
                .success-badge {
                    background-color: #10b981;
                    color: white;
                    padding: 10px 20px;
                    border-radius: 20px;
                    display: inline-block;
                    margin: 10px 0;
                    font-weight: bold;
                }
            </style>
        </head>
        <body>
            <div class='email-container'>
                <div class='header'>
                    <h1>Payment Confirmed!</h1>
                    <p>Your subscription is now active</p>
                </div>

                <div class='content'>
                    <h2>Hello {$name},</h2>

                    <p>Thank you for your payment! Your subscription has been successfully activated.</p>

                    <div class='success-badge'>Active</div>

                    <div class='confirmation-box'>
                        <div class='detail-row'>
                            <span class='detail-label'>Plan:</span>
                            <span class='detail-value'>{$planName}</span>
                        </div>
                        <div class='detail-row'>
                            <span class='detail-label'>Amount:</span>
                            <span class='detail-value amount'>{$currency} {$amount}</span>
                        </div>
                        <div class='detail-row'>
                            <span class='detail-label'>Payment Method:</span>
                            <span class='detail-value'>{$paymentMethod}</span>
                        </div>
                        <div class='detail-row'>
                            <span class='detail-label'>Transaction ID:</span>
                            <span class='detail-value'>{$transactionID}</span>
                        </div>
                        <div class='detail-row' style='border-bottom: none;'>
                            <span class='detail-label'>Date:</span>
                            <span class='detail-value'>{$date}</span>
                        </div>
                    </div>

                    <p>You can now access all premium features. Start learning with Our Grammar today!</p>

                    <a href='http://localhost:5173/dashboard' class='cta-button'>Go to Dashboard</a>

                    <p style='margin-top: 30px; color: #666;'>
                        If you have any questions, please contact us at ourgrammar123@gmail.com
                    </p>
                    
                    <p style='margin-top: 20px; padding: 15px; background-color: #f0f8ff; border-radius: 5px; font-size: 12px; color: #555;'>
                        <strong>ðŸ’¾ Receipt Attached:</strong> Your payment receipt is attached to this email for your records.
                    </p>
                </div>

                <div class='footer'>
                    <p>&copy; 2025 Our Grammar. All rights reserved.</p>
                    <p>This is an automated email. Please do not reply directly.</p>
                </div>
            </div>
        </body>
        </html>
        ";
    }

    /**
     * Welcome email template
     */
    private function getWelcomeTemplate($name, $planName) {
        return "
        <!DOCTYPE html>
        <html>
        <head>
            <meta charset='UTF-8'>
            <style>
                body {
                    font-family: Arial, sans-serif;
                    background-color: #f5f5f5;
                    margin: 0;
                    padding: 20px;
                }
                .email-container {
                    background-color: white;
                    max-width: 600px;
                    margin: 0 auto;
                    border-radius: 10px;
                    box-shadow: 0 2px 10px rgba(0,0,0,0.1);
                    overflow: hidden;
                }
                .header {
                    background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
                    color: white;
                    padding: 30px;
                    text-align: center;
                }
                .header h1 {
                    margin: 0;
                    font-size: 28px;
                }
                .content {
                    padding: 30px;
                }
                .content h2 {
                    color: #333;
                    margin-top: 0;
                }
                .feature-list {
                    list-style: none;
                    padding: 0;
                }
                .feature-list li {
                    padding: 10px 0;
                    color: #666;
                }
                .feature-list li:before {
                    content: 'âœ“ ';
                    color: #10b981;
                    font-weight: bold;
                    margin-right: 10px;
                }
                .cta-button {
                    background-color: #667eea;
                    color: white;
                    padding: 12px 30px;
                    text-decoration: none;
                    border-radius: 5px;
                    display: inline-block;
                    margin: 20px 0;
                }
                .footer {
                    background-color: #f9f9f9;
                    padding: 20px;
                    text-align: center;
                    font-size: 12px;
                    color: #666;
                    border-top: 1px solid #eee;
                }
            </style>
        </head>
        <body>
            <div class='email-container'>
                <div class='header'>
                    <h1>Welcome to Our Grammar! ðŸŽ‰</h1>
                    <p>Your premium subscription is active</p>
                </div>

                <div class='content'>
                    <h2>Hi {$name},</h2>

                    <p>Welcome to Our Grammar! We're excited to have you as a premium member.</p>

                    <p><strong>Your Plan: {$planName}</strong></p>

                    <h3>What You Can Now Access:</h3>
                    <ul class='feature-list'>
                        <li>Advanced grammar exercises</li>
                        <li>Personalized learning paths</li>
                        <li>Premium content library</li>
                        <li>Priority support</li>
                        <li>Achievement badges</li>
                    </ul>

                    <a href='http://localhost:5173/dashboard' class='cta-button'>Start Learning Now</a>

                    <p style='margin-top: 30px; color: #666;'>
                        Have questions? Check out our <a href='#' style='color: #667eea;'>help center</a> or contact support@ourgrammar.com
                    </p>
                </div>

                <div class='footer'>
                    <p>&copy; 2025 Our Grammar. All rights reserved.</p>
                </div>
            </div>
        </body>
        </html>
        ";
    }
}
