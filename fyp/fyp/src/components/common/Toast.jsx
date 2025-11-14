import React from 'react';
import { useToast } from '../../context/ToastContext';
import { AlertCircle, CheckCircle2, Info, AlertTriangle, X } from 'lucide-react';
import '../../styles/Toast.css';

const Toast = () => {
  const { toasts, removeToast } = useToast();

  const getIcon = (type) => {
    const iconProps = { size: 20, strokeWidth: 2.5 };
    switch (type) {
      case 'success':
        return (
          <div className="toast-icon toast-icon-success">
            <CheckCircle2 {...iconProps} />
          </div>
        );
      case 'error':
        return (
          <div className="toast-icon toast-icon-error">
            <AlertCircle {...iconProps} />
          </div>
        );
      case 'warning':
        return (
          <div className="toast-icon toast-icon-warning">
            <AlertTriangle {...iconProps} />
          </div>
        );
      case 'info':
      default:
        return (
          <div className="toast-icon toast-icon-info">
            <Info {...iconProps} />
          </div>
        );
    }
  };

  return (
    <div className="toast-container">
      {toasts.map(toast => (
        <div 
          key={toast.id} 
          className={`toast toast-${toast.type || 'info'}`}
          role="alert"
          aria-live="polite"
        >
          <div className="toast-content">
            {getIcon(toast.type)}
            <p className="toast-message">{toast.message}</p>
          </div>
          <button
            className="toast-close"
            onClick={() => removeToast(toast.id)}
            aria-label="Close notification"
          >
            <X size={18} />
          </button>
        </div>
      ))}
    </div>
  );
};

export default Toast;
