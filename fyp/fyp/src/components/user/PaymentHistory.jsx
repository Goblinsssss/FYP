import React, { useState, useEffect } from 'react';
import { Search, Eye, Download, X, ArrowUpDown, FilterX } from 'lucide-react';
import axios from 'axios';
import API_BASE_URL from '../../utils/apiConfig';
import Pagination from '../shared/Pagination';
import UserSidebar from './UserSidebar';
import UserTopBar from '../shared/UserTopBar';
import '../../styles/PaymentHistory.css';
import '../../styles/Common.css';
import '../../styles/LoadingSpinner.css';

const PaymentHistory = ({ onLogout }) => {
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [payments, setPayments] = useState([]);
  const [filteredPayments, setFilteredPayments] = useState([]);
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [showViewModal, setShowViewModal] = useState(false);
  const [selectedPayment, setSelectedPayment] = useState(null);
  const [loading, setLoading] = useState(true);
  const [sortConfig, setSortConfig] = useState({ key: 'createdAt', direction: 'desc' });
  const [currentPage, setCurrentPage] = useState(1);
  const [itemsPerPage, setItemsPerPage] = useState(10);
  const [toast, setToast] = useState({ show: false, message: '', type: '' });

  // Toast notification function
  const showToast = (message, type = 'success') => {
    setToast({ show: true, message, type });
    setTimeout(() => {
      setToast({ show: false, message: '', type: '' });
    }, 3000);
  };

  // Fetch payment history
  useEffect(() => {
    fetchPaymentHistory();
  }, []);

  const fetchPaymentHistory = async () => {
    try {
      setLoading(true);
      const token = localStorage.getItem('token');
      
      if (!token) {
        showToast('No authentication token found', 'error');
        setLoading(false);
        return;
      }

      const response = await axios.get(
        `${API_BASE_URL}/payment-history.php`,
        {
          headers: {
            'Authorization': `Bearer ${token}`,
            'Content-Type': 'application/json'
          }
        }
      );

      if (response.data.success) {
        const paymentsData = Array.isArray(response.data.payments) ? response.data.payments : [];
        setPayments(paymentsData);
        setFilteredPayments(paymentsData);
      } else {
        showToast('Failed to load payment history', 'error');
        setPayments([]);
        setFilteredPayments([]);
      }
    } catch (error) {
      console.error('Error fetching payment history:', error);
      showToast('Error loading payment history', 'error');
      setPayments([]);
      setFilteredPayments([]);
    } finally {
      setLoading(false);
    }
  };

  // Clear all filters
  const handleClearFilters = () => {
    setSearchTerm('');
    setStatusFilter('all');
    setDateFrom('');
    setDateTo('');
  };

  // Handle From Date change with validation
  const handleDateFromChange = (value) => {
    setDateFrom(value);
    // If To Date is set and From Date is later than To Date, clear To Date
    if (value && dateTo && new Date(value) > new Date(dateTo)) {
      setDateTo('');
      showToast('To Date cleared - From Date cannot be later than To Date', 'info');
    }
  };

  // Handle To Date change with validation
  const handleDateToChange = (value) => {
    // Validate that To Date is not earlier than From Date
    if (dateFrom && value && new Date(value) < new Date(dateFrom)) {
      showToast('To Date cannot be earlier than From Date', 'error');
      return; // Don't set the value
    }
    setDateTo(value);
  };

  // Search and filter
  useEffect(() => {
    let filtered = payments.filter(payment => {
      const matchesSearch = 
        (payment.productName || '').toLowerCase().includes(searchTerm.toLowerCase()) ||
        (payment.paymentMethod || '').toLowerCase().includes(searchTerm.toLowerCase());
      
      const matchesStatus = 
        statusFilter === 'all' ||
        (statusFilter === 'completed' && payment.status.toLowerCase() === 'completed') ||
        (statusFilter === 'failed' && (payment.status.toLowerCase() === 'failed' || payment.status.toLowerCase() === 'cancelled'));
      
      // Date range filtering
      let matchesDate = true;
      if (dateFrom || dateTo) {
        const paymentDate = new Date(payment.createdAt);
        
        // Debug logging
        console.log('Date Filter Debug:', {
          paymentDate: paymentDate,
          dateFrom: dateFrom,
          dateTo: dateTo,
          paymentDateString: payment.createdAt
        });
        
        if (dateFrom) {
          const fromDate = new Date(dateFrom);
          fromDate.setHours(0, 0, 0, 0);
          const matches = paymentDate >= fromDate;
          console.log('From Date Check:', {
            paymentDate: paymentDate.toISOString(),
            fromDate: fromDate.toISOString(),
            matches: matches
          });
          matchesDate = matchesDate && matches;
        }
        if (dateTo) {
          const toDate = new Date(dateTo);
          toDate.setHours(23, 59, 59, 999);
          const matches = paymentDate <= toDate;
          console.log('To Date Check:', {
            paymentDate: paymentDate.toISOString(),
            toDate: toDate.toISOString(),
            matches: matches
          });
          matchesDate = matchesDate && matches;
        }
      }
      
      return matchesSearch && matchesStatus && matchesDate;
    });
    
    // Apply sorting
    filtered = sortData(filtered, sortConfig.key, sortConfig.direction);
    setFilteredPayments(filtered);
    setCurrentPage(1);
  }, [searchTerm, statusFilter, dateFrom, dateTo, payments, sortConfig]);

  // Sorting function
  const sortData = (data, key, direction) => {
    return [...data].sort((a, b) => {
      let aValue = a[key];
      let bValue = b[key];

      // Handle null/undefined values
      if (aValue === null || aValue === undefined) return 1;
      if (bValue === null || bValue === undefined) return -1;

      // Special handling for dates
      if (key === 'createdAt') {
        aValue = new Date(aValue);
        bValue = new Date(bValue);
      } else if (key === 'amount') {
        aValue = parseFloat(aValue);
        bValue = parseFloat(bValue);
      } else {
        // Convert to lowercase for string comparison
        if (typeof aValue === 'string') aValue = aValue.toLowerCase();
        if (typeof bValue === 'string') bValue = bValue.toLowerCase();
      }

      if (aValue < bValue) {
        return direction === 'asc' ? -1 : 1;
      }
      if (aValue > bValue) {
        return direction === 'asc' ? 1 : -1;
      }
      return 0;
    });
  };

  // Handle column sort
  const handleSort = (key) => {
    let direction = 'asc';
    if (sortConfig.key === key && sortConfig.direction === 'asc') {
      direction = 'desc';
    }
    setSortConfig({ key, direction });
  };

  // View payment details
  const handleView = (payment) => {
    setSelectedPayment(payment);
    setShowViewModal(true);
  };

  // Download receipt as PDF - Direct download
  const handleDownload = (payment) => {
    try {
      // Create PDF element and append to DOM temporarily
      const element = document.createElement('div');
      element.id = 'pdf-receipt-element';
      element.style.position = 'fixed';
      element.style.left = '-9999px';
      element.style.top = '-9999px';
      element.style.width = '800px';
      element.style.backgroundColor = 'white';
      
      element.innerHTML = `
        <div style="padding: 20px; font-family: Arial, sans-serif; max-width: 800px; width: 100%;">
          <div style="background: linear-gradient(135deg, #1e3c72 0%, #2a5298 100%); color: white; padding: 30px; border-radius: 8px; margin-bottom: 30px; text-align: center;">
            <h1 style="margin: 0; font-size: 28px; letter-spacing: 1px;">PAYMENT RECEIPT</h1>
            <p style="margin: 8px 0 0 0; font-size: 14px; opacity: 0.9;">Transaction Confirmation</p>
          </div>
          
          <div style="margin-bottom: 30px;">
            <div style="display: flex; justify-content: space-between; padding: 12px 0; border-bottom: 1px solid #e5e7eb; font-size: 14px;">
              <span style="font-weight: 600; color: #1e3c72; min-width: 150px;">Payment ID:</span>
              <span style="text-align: right; color: #333; font-weight: 500;">${payment.paymentID}</span>
            </div>
            <div style="display: flex; justify-content: space-between; padding: 12px 0; border-bottom: 1px solid #e5e7eb; font-size: 14px;">
              <span style="font-weight: 600; color: #1e3c72; min-width: 150px;">Date:</span>
              <span style="text-align: right; color: #333; font-weight: 500;">${formatDate(payment.createdAt)}</span>
            </div>
            <div style="display: flex; justify-content: space-between; padding: 12px 0; border-bottom: 1px solid #e5e7eb; font-size: 14px;">
              <span style="font-weight: 600; color: #1e3c72; min-width: 150px;">Product:</span>
              <span style="text-align: right; color: #333; font-weight: 500;">${payment.productName}</span>
            </div>
            <div style="display: flex; justify-content: space-between; padding: 12px 0; border-bottom: 1px solid #e5e7eb; font-size: 14px;">
              <span style="font-weight: 600; color: #1e3c72; min-width: 150px;">Amount:</span>
              <span style="text-align: right; color: #333; font-weight: 500;"><strong>${formatCurrency(payment.amount, payment.currency)}</strong></span>
            </div>
            <div style="display: flex; justify-content: space-between; padding: 12px 0; border-bottom: 1px solid #e5e7eb; font-size: 14px;">
              <span style="font-weight: 600; color: #1e3c72; min-width: 150px;">Payment Method:</span>
              <span style="text-align: right; color: #333; font-weight: 500;">${payment.paymentMethod === 'card' ? 'Credit Card' : `${payment.walletType} (E-Wallet)`}</span>
            </div>
            <div style="display: flex; justify-content: space-between; padding: 12px 0; border-bottom: 1px solid #e5e7eb; font-size: 14px;">
              <span style="font-weight: 600; color: #1e3c72; min-width: 150px;">Status:</span>
              <span style="text-align: right; color: #333; font-weight: 500;"><strong>${payment.status}</strong></span>
            </div>
            ${payment.unlockTier ? `
            <div style="display: flex; justify-content: space-between; padding: 12px 0; font-size: 14px;">
              <span style="font-weight: 600; color: #1e3c72; min-width: 150px;">Unlocks Tier:</span>
              <span style="text-align: right; color: #333; font-weight: 500;">${payment.unlockTier}</span>
            </div>
            ` : ''}
          </div>
          
          <div style="text-align: center; padding-top: 20px; border-top: 2px solid #e5e7eb; margin-top: 30px;">
            <p style="margin: 8px 0; font-size: 16px; font-weight: 600; color: #1e3c72; margin-bottom: 10px;">Thank you for your purchase!</p>
            <p style="margin: 8px 0; font-size: 13px; color: #64748b;">For support, please contact our team at admin@ourgrammar.com</p>
            <p style="margin: 8px 0; font-size: 12px; color: #64748b; margin-top: 15px;">Generated: ${new Date().toLocaleString()}</p>
          </div>
        </div>
      `;

      // Append element to body so html2canvas can find it
      document.body.appendChild(element);

      // Load html2canvas from CDN
      const script1 = document.createElement('script');
      script1.src = 'https://cdnjs.cloudflare.com/ajax/libs/html2canvas/1.4.1/html2canvas.min.js';
      script1.onerror = () => {
        document.body.removeChild(element);
        showToast('Failed to load PDF library', 'error');
      };
      document.head.appendChild(script1);

      script1.onload = () => {
        const script2 = document.createElement('script');
        script2.src = 'https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js';
        script2.onerror = () => {
          document.body.removeChild(element);
          showToast('Failed to load PDF library', 'error');
        };
        document.head.appendChild(script2);

        script2.onload = () => {
          const { jsPDF } = window.jspdf;
          html2canvas(element, { scale: 2, useCORS: true, logging: false }).then(canvas => {
            try {
              const imgData = canvas.toDataURL('image/png');
              const pdf = new jsPDF('p', 'mm', 'a4');
              const imgWidth = 190;
              const imgHeight = (canvas.height * imgWidth) / canvas.width;
              pdf.addImage(imgData, 'PNG', 10, 10, imgWidth, imgHeight);
              pdf.save(`receipt-${payment.paymentID}.pdf`);
              showToast('Receipt downloaded successfully!', 'success');
            } catch (err) {
              console.error('PDF generation error:', err);
              showToast('Failed to generate PDF', 'error');
            } finally {
              document.body.removeChild(element);
            }
          }).catch(err => {
            console.error('Canvas conversion error:', err);
            document.body.removeChild(element);
            showToast('Failed to create receipt', 'error');
          });
        };
      };
    } catch (error) {
      console.error('Error downloading receipt:', error);
      showToast('Failed to download receipt', 'error');
    }
  };

  const formatDate = (dateString) => {
    if (!dateString) return 'N/A';
    return new Date(dateString).toLocaleDateString('en-US', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    });
  };

  const formatCurrency = (amount, currency) => {
    const currencySymbols = {
      usd: '$',
      myr: 'RM',
      cny: '¥'
    };
    return `${currencySymbols[currency] || currency.toUpperCase()} ${parseFloat(amount).toFixed(2)}`;
  };

  const getPaymentMethodBadge = (method, walletType) => {
    const methodLabel = method === 'card' ? 'Credit Card' : `${walletType} (E-Wallet)`;
    return <span className="method-badge">{methodLabel}</span>;
  };

  const getStatusBadge = (status) => {
    const statusClass = status.toLowerCase();
    return <span className={`status-badge status-${statusClass}`}>{status}</span>;
  };

  // Pagination calculations
  const totalPages = Math.ceil(filteredPayments.length / itemsPerPage);
  const startIndex = (currentPage - 1) * itemsPerPage;
  const endIndex = startIndex + itemsPerPage;
  const paginatedPayments = filteredPayments.slice(startIndex, endIndex);

  const handlePageChange = (page) => {
    setCurrentPage(page);
  };

  const handleItemsPerPageChange = (newItemsPerPage) => {
    setItemsPerPage(newItemsPerPage);
    setCurrentPage(1);
  };

  return (
    <div className="payment-history-container">
      <UserSidebar sidebarOpen={sidebarOpen} setSidebarOpen={setSidebarOpen} onLogout={onLogout} />
      
      <div className="main-content">
        <UserTopBar 
          title="My Transactions"
          onLogout={onLogout}
          showProfile={true}
        />

        <div className="payment-history-content">
          {/* Toast Notification */}
          {toast.show && (
            <div className={`toast-notification toast-${toast.type}`}>
              {toast.message}
            </div>
          )}

          {/* Header Section with Search and Filters */}
          <div className="filters-wrapper">
            <div className="search-filter-container">
              <div className="search-bar">
                <Search size={20} />
                <input
                  type="text"
                  placeholder="Search by product or method..."
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                />
              </div>
              <div className="filter-item filter-compact">
                <label>Status:</label>
                <select 
                  value={statusFilter} 
                  onChange={(e) => setStatusFilter(e.target.value)}
                >
                  <option value="all">All Transactions</option>
                  <option value="completed">Completed</option>
                  <option value="failed">Failed</option>
                </select>
              </div>
              <div className="filter-item filter-compact">
                <label>From Date:</label>
                <input
                  type="date"
                  value={dateFrom}
                  onChange={(e) => handleDateFromChange(e.target.value)}
                />
              </div>
              <div className="filter-item filter-compact">
                <label>To Date:</label>
                <input
                  type="date"
                  value={dateTo}
                  onChange={(e) => handleDateToChange(e.target.value)}
                />
              </div>
              <button 
                className="btn-clear-filters" 
                onClick={handleClearFilters}
                title="Clear all filters"
              >
                <FilterX size={20} />
              </button>
            </div>
          </div>

          {/* Payments Table */}
          {loading ? (
            <div className="loading-state">
              <div className="spinner"></div>
              <p>Loading your payment history...</p>
            </div>
          ) : (
            <div className="table-container">
              <table className="payments-table users-table">
                <thead>
                  <tr>
                    <th onClick={() => handleSort('createdAt')} className="sortable">
                      Date {sortConfig.key === 'createdAt' && (sortConfig.direction === 'asc' ? '↑' : '↓')}
                    </th>
                    <th onClick={() => handleSort('productName')} className="sortable">
                      Product {sortConfig.key === 'productName' && (sortConfig.direction === 'asc' ? '↑' : '↓')}
                    </th>
                    <th onClick={() => handleSort('amount')} className="sortable">
                      Amount {sortConfig.key === 'amount' && (sortConfig.direction === 'asc' ? '↑' : '↓')}
                    </th>
                    <th onClick={() => handleSort('paymentMethod')} className="sortable">
                      Method {sortConfig.key === 'paymentMethod' && (sortConfig.direction === 'asc' ? '↑' : '↓')}
                    </th>
                    <th onClick={() => handleSort('status')} className="sortable">
                      Status {sortConfig.key === 'status' && (sortConfig.direction === 'asc' ? '↑' : '↓')}
                    </th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {paginatedPayments.length === 0 ? (
                    <tr>
                      <td colSpan="6" style={{ textAlign: 'center', padding: '40px' }}>
                        {filteredPayments.length === 0 && payments.length === 0 
                          ? 'No payment transactions found'
                          : 'No transactions match your filters'}
                      </td>
                    </tr>
                  ) : (
                    paginatedPayments.map(payment => (
                      <tr key={payment.paymentID}>
                        <td>{formatDate(payment.createdAt)}</td>
                        <td>
                          <div>
                            <p className="product-name">{payment.productName}</p>
                            {payment.unlockTier && (
                              <p className="unlock-tier">Unlocks: {payment.unlockTier}</p>
                            )}
                          </div>
                        </td>
                        <td>
                          <strong>{formatCurrency(payment.amount, payment.currency)}</strong>
                        </td>
                        <td>{getPaymentMethodBadge(payment.paymentMethod, payment.walletType)}</td>
                        <td>{getStatusBadge(payment.status)}</td>
                        <td>
                          <div className="action-buttons">
                            <button
                              className="btn-icon btn-view"
                              onClick={() => handleView(payment)}
                              title="View Details"
                            >
                              <Eye size={16} />
                            </button>
                            <button
                              className="btn-icon btn-download"
                              onClick={() => handleDownload(payment)}
                              title="Download Receipt"
                            >
                              <Download size={16} />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          )}

          {/* Pagination */}
          {!loading && filteredPayments.length > 0 && (
            <Pagination
              currentPage={currentPage}
              totalPages={totalPages}
              totalItems={filteredPayments.length}
              itemsPerPage={itemsPerPage}
              onPageChange={handlePageChange}
              onItemsPerPageChange={handleItemsPerPageChange}
            />
          )}

          {/* Summary Stats */}
          {filteredPayments.length > 0 && (
            <div className="summary-stats">
              <div className="stat-card">
                <label>Total Transactions</label>
                <p className="stat-value">{filteredPayments.length}</p>
              </div>
              <div className="stat-card">
                <label>Total Spent</label>
                <p className="stat-value">
                  {(() => {
                    const completed = filteredPayments.filter(p => p.status.toLowerCase() === 'completed');
                    if (completed.length === 0) return 'RM 0.00';
                    const byCurrency = {};
                    completed.forEach(p => {
                      byCurrency[p.currency] = (byCurrency[p.currency] || 0) + parseFloat(p.amount);
                    });
                    return Object.entries(byCurrency)
                      .map(([curr, amount]) => formatCurrency(amount, curr))
                      .join(' + ');
                  })()}
                </p>
              </div>
              <div className="stat-card">
                <label>Completed</label>
                <p className="stat-value">
                  {filteredPayments.filter(p => p.status.toLowerCase() === 'completed').length}
                </p>
              </div>
              <div className="stat-card">
                <label>Failed</label>
                <p className="stat-value">
                  {filteredPayments.filter(p => p.status.toLowerCase() === 'failed' || p.status.toLowerCase() === 'cancelled').length}
                </p>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* View Payment Modal */}
      {showViewModal && selectedPayment && (
        <div className="modal-overlay" onClick={() => setShowViewModal(false)}>
          <div className="modal-content" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3>Payment Details</h3>
              <button className="close-btn" onClick={() => setShowViewModal(false)}>
                <X size={24} />
              </button>
            </div>
            <div className="modal-body">
              <div className="detail-row">
                <strong>Product:</strong>
                <span>{selectedPayment.productName}</span>
              </div>
              <div className="detail-row">
                <strong>Amount:</strong>
                <span>{formatCurrency(selectedPayment.amount, selectedPayment.currency)}</span>
              </div>
              <div className="detail-row">
                <strong>Payment Method:</strong>
                <span>{getPaymentMethodBadge(selectedPayment.paymentMethod, selectedPayment.walletType)}</span>
              </div>
              <div className="detail-row">
                <strong>Status:</strong>
                <span>{getStatusBadge(selectedPayment.status)}</span>
              </div>
              <div className="detail-row">
                <strong>Date:</strong>
                <span>{formatDate(selectedPayment.createdAt)}</span>
              </div>
              {selectedPayment.unlockTier && (
                <div className="detail-row">
                  <strong>Unlocks:</strong>
                  <span>{selectedPayment.unlockTier}</span>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default PaymentHistory;
