document.addEventListener('DOMContentLoaded', function() {
    loadClientDetails();
    
    // Add event listener for the export button
    const exportBtn = document.getElementById('exportPaymentsBtn');
    if (exportBtn) {
        exportBtn.addEventListener('click', exportPaymentsToCSV);
    }
});

async function loadClientDetails() {
    try {
        // Extract loan ID from URL path
        const pathParts = window.location.pathname.split('/');
        const loanId = pathParts[pathParts.length - 1];
        
        if (!loanId || isNaN(loanId)) {
            throw new Error('No valid loan ID provided in URL');
        }
        
        const response = await fetch(`/api/loans/${loanId}`);
        
        if (!response.ok) {
            const errorData = await response.json();
            throw new Error(errorData.error || 'Failed to load client details');
        }
        
        const loan = await response.json();
        const container = document.getElementById('clientDetails');
        
        if (!container) {
            console.warn('Client details container not found');
            return;
        }

        // Format the loan details into HTML
        container.innerHTML = `
            <div class="card">
                <div class="card-body">
                    <h5 class="card-title">${loan.borrower_name}</h5>
                    <p class="card-text">
                        <strong>Principal Amount:</strong> ₱${loan.principal_amount?.toFixed(2) || '0.00'}<br>
                        <strong>Term:</strong> ${loan.term_months} months<br>
                        <strong>Payment Frequency:</strong> ${loan.payment_frequency || 'N/A'}<br>
                        <strong>Payment per Period:</strong> ₱${loan.payment_per_period?.toFixed(2) || '0.00'}<br>
                        <strong>Total Collectible:</strong> ₱${(loan.payment_per_period * loan.number_of_payments)?.toFixed(2) || '0.00'}<br>
                        <strong>Amount Paid:</strong> ₱${loan.payments_collected?.toFixed(2) || '0.00'}<br>
                        <strong>Remaining Balance:</strong> ₱${loan.unpaid_balance?.toFixed(2) || '0.00'}<br>
                        <strong>Start Date:</strong> ${new Date(loan.start_date).toLocaleDateString()}<br>
                        <strong>Due Date:</strong> ${new Date(loan.due_date).toLocaleDateString()}
                    </p>
                </div>
            </div>
        `;
        
        // Load payment history if the element exists
        const paymentHistoryContainer = document.getElementById('paymentHistory');
        if (paymentHistoryContainer) {
            loadPaymentHistory(loanId);
        }
        
    } catch (error) {
        console.error('Error loading client details:', error);
        const container = document.getElementById('clientDetails');
        if (container) {
            container.innerHTML = `
                <div class="alert alert-danger">
                    Error: ${error.message || 'Failed to load client details'}
                </div>
            `;
        }
    }
}

async function loadPaymentHistory(loanId) {
    try {
        // First, get the loan details which includes the payments
        const response = await fetch(`/api/loans/${loanId}`);
        
        if (!response.ok) {
            throw new Error('Failed to load payment history');
        }
        
        const data = await response.json();
        const payments = data.payments || [];
        const container = document.getElementById('paymentHistory');
        
        if (!container) return;
        
        if (!payments || payments.length === 0) {
            container.innerHTML = `
                <tr>
                    <td colspan="3" class="text-center">No payment history found</td>
                </tr>`;
            return;
        }
        
        // Clear existing rows
        container.innerHTML = '';
        
        // Add payment rows
        payments.forEach(payment => {
            const row = document.createElement('tr');
            row.innerHTML = `
                <td>${new Date(payment.payment_date).toLocaleDateString()}</td>
                <td>₱${parseFloat(payment.amount).toFixed(2)}</td>
                <td>${payment.payment_number || ''}</td>
            `;
            container.appendChild(row);
        });
        
    } catch (error) {
        console.error('Error loading payment history:', error);
        const container = document.getElementById('paymentHistory');
        if (container) {
            container.innerHTML = `
                <tr>
                    <td colspan="3" class="text-center text-danger">
                        Error loading payment history: ${error.message || 'Unknown error'}
                    </td>
                </tr>`;
        }
    }
}

async function exportPaymentsToCSV() {
    try {
        // Extract loan ID from URL path
        const pathParts = window.location.pathname.split('/');
        const loanId = pathParts[pathParts.length - 1];
        
        if (!loanId || isNaN(loanId)) {
            throw new Error('No valid loan ID found');
        }
        
        const exportBtn = document.getElementById('exportPaymentsBtn');
        const originalText = exportBtn.innerHTML;
        
        // Show loading state
        exportBtn.disabled = true;
        exportBtn.innerHTML = `
            <span class="spinner-border spinner-border-sm" role="status" aria-hidden="true"></span>
            Exporting...
        `;
        
        // Trigger the download
        const response = await fetch(`/api/loans/${loanId}/export-payments`);
        
        if (!response.ok) {
            const errorData = await response.json();
            throw new Error(errorData.error || 'Failed to export payments');
        }
        
        // Get the filename from the Content-Disposition header or generate one
        let filename = `payments_${loanId}_${new Date().toISOString().split('T')[0]}.csv`;
        const contentDisposition = response.headers.get('Content-Disposition');
        if (contentDisposition) {
            const filenameMatch = contentDisposition.match(/filename="?([^;"]+)"?/);
            if (filenameMatch && filenameMatch[1]) {
                filename = filenameMatch[1];
            }
        }
        
        // Create a blob and download link
        const blob = await response.blob();
        const url = window.URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        
        // Clean up
        window.URL.revokeObjectURL(url);
        document.body.removeChild(a);
        
    } catch (error) {
        console.error('Export failed:', error);
        alert(`Failed to export payments: ${error.message || 'Unknown error'}`);
    } finally {
        // Reset button state
        const exportBtn = document.getElementById('exportPaymentsBtn');
        if (exportBtn) {
            exportBtn.disabled = false;
            exportBtn.innerHTML = '<i class="bi bi-download"></i> Export Payments to CSV';
        }
    }
}