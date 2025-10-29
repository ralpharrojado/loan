// Initialize pagination variables
let currentPage = 1;
const perPage = 10;
let totalPages = 1;
let totalItems = 0;

document.addEventListener('DOMContentLoaded', function() {
    const loanForm = document.getElementById('loanForm');
    const paymentForm = document.getElementById('paymentForm');
    const timeFilter = document.getElementById('timeFilter');
    const searchLoans = document.getElementById('searchLoans');
    
    // Initialize select2
    $('#loan_select').select2({
        placeholder: 'Search borrower name...',
        allowClear: true,
        ajax: {
            url: '/api/loans/search',
            dataType: 'json',
            delay: 250,
            data: function(params) {
                return {
                    q: params.term || '',
                    page: params.page || 1
                };
            },
            processResults: function(data) {
                return {
                    results: data.map(loan => ({
                        id: loan.id,
                        text: `${loan.borrower_name} (₱${loan.unpaid_balance ? loan.unpaid_balance.toFixed(2) : '0.00'} remaining)`
                    }))
                };
            },
            cache: true
        },
        minimumInputLength: 1
    });
    
    // Load initial data
    updateData();
    updateLoanSelect();
    
    // Add event listeners
    loanForm?.addEventListener('submit', handleLoanSubmit);
    paymentForm?.addEventListener('submit', handlePaymentSubmit);
    timeFilter?.addEventListener('change', updateData);
    
    const editForm = document.getElementById('editLoanForm');
    if (editForm) {
        editForm.addEventListener('submit', handleEditLoanSubmit);
    }
    
    searchLoans?.addEventListener('input', filterLoans);
    
    // Set today's date as default and update stats
    const today = new Date().toISOString().split('T')[0];
    const summaryDate = document.getElementById('summaryDate');
    if (summaryDate) {
        summaryDate.value = today;
    }
    
    // Set up pagination event listeners
    const prevPageBtn = document.getElementById('prevPage');
    const nextPageBtn = document.getElementById('nextPage');
    const exportLoansBtn = document.getElementById('exportLoans');
    
    if (prevPageBtn) {
        prevPageBtn.addEventListener('click', function(e) {
            e.preventDefault();
            if (currentPage > 1) {
                currentPage--;
                updateData();
            }
        });
    }
    
    if (nextPageBtn) {
        nextPageBtn.addEventListener('click', function(e) {
            e.preventDefault();
            if (currentPage < totalPages) {
                currentPage++;
                updateData();
            }
        });
    }
    
    if (exportLoansBtn) {
        exportLoansBtn.addEventListener('click', exportLoansToCSV);
    }
    
    // Initial stats update
    updateSummaryStats();
});

async function handleLoanSubmit(e) {
    e.preventDefault();
    
    const formData = {
        borrower_name: document.getElementById('borrower_name').value,
        principal_amount: parseFloat(document.getElementById('principal_amount').value),
        term_months: parseInt(document.getElementById('term_months').value),
        payment_frequency: document.getElementById('payment_frequency').value,
        number_of_payments: parseInt(document.getElementById('number_of_payments').value),
        payment_per_period: parseFloat(document.getElementById('payment_per_period').value),
        start_date: document.getElementById('start_date').value,
        due_date: document.getElementById('due_date').value
    };
    
    try {
        const response = await fetch('/api/loans', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json'
            },
            body: JSON.stringify(formData)
        });
        
        if (response.ok) {
            document.getElementById('loanForm').reset();
            updateData();
            updateLoanSelect();
        } else {
            const errorData = await response.json();
            alert('Error adding loan: ' + (errorData.error || 'Unknown error'));
        }
    } catch (error) {
        console.error('Error:', error);
        alert('Error adding loan');
    }
}

async function handlePaymentSubmit(e) {
    e.preventDefault();
    
    const loanId = document.getElementById('loan_select').value;
    const amount = parseFloat(document.getElementById('payment_amount').value);
    const paymentDate = document.getElementById('payment_date').value;
    
    if (!loanId || isNaN(amount) || amount <= 0) {
        alert('Please select a borrower and enter a valid payment amount');
        return;
    }
    
    try {
        const response = await fetch('/api/payments', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
            },
            body: JSON.stringify({
                loan_id: loanId,
                amount: amount,
                payment_date: paymentDate || new Date().toISOString().split('T')[0]
            })
        });
        
        if (!response.ok) {
            const errorData = await response.json();
            throw new Error(errorData.error || 'Failed to record payment');
        }
        
        const data = await response.json();
        
        // Show success message
        alert('Payment recorded successfully!');
        
        // Clear only the amount and date fields, keep the selected borrower
        document.getElementById('payment_amount').value = '';
        document.getElementById('payment_date').value = '';
        
        // Refresh the data
        updateData();
        updateSummaryStats();
        
        // Focus on the amount field for the next payment
        document.getElementById('payment_amount').focus();
        
    } catch (error) {
        console.error('Error recording payment:', error);
        alert(`Failed to record payment: ${error.message || 'Unknown error'}`);
    }
}

async function updateData() {
    try {
        const searchTerm = document.getElementById('searchLoans').value;
        const url = new URL('/api/loans', window.location.origin);
        url.searchParams.append('page', currentPage);
        url.searchParams.append('per_page', perPage);
        if (searchTerm) {
            url.searchParams.append('search', searchTerm);
        }
        
        console.log('Fetching data from:', url.toString());
        const response = await fetch(url.toString());
        
        if (!response.ok) {
            const errorText = await response.text();
            console.error('Error response:', errorText);
            throw new Error(`HTTP error! status: ${response.status}`);
        }
        
        const data = await response.json();
        console.log('API Response:', data);
        
        if (data && data.loans) {
            updateSummaryTable(data.loans);
            updateTotalStats(data.loans);
            updatePaginationUI(data);
        } else {
            console.error('Unexpected response format:', data);
            updateSummaryTable([]);
        }
    } catch (error) {
        console.error('Error in updateData:', error);
        alert('Failed to load loans. Please check the console for details.');
        updateSummaryTable([]);
    }
}

async function updateLoanSelect() {
    try {
        const response = await fetch('/api/loans?per_page=1000');
        const data = await response.json();
        
        if (!response.ok) {
            throw new Error(data.error || 'Failed to load loans');
        }
        
        // Handle both array and paginated response formats
        const loans = Array.isArray(data) ? data : (data.loans || []);
        const select = document.getElementById('loan_select');
        
        if (!select) {
            console.warn('Loan select element not found');
            return;
        }
        
        // Clear existing options except the first one
        while (select.options.length > 1) {
            select.remove(1);
        }
        
        // Add loans with positive balance to the select
        loans.forEach(loan => {
            if (loan.unpaid_balance > 0) {
                const option = document.createElement('option');
                option.value = loan.id;
                option.textContent = `${loan.borrower_name} (₱${loan.unpaid_balance.toFixed(2)} remaining)`;
                select.appendChild(option);
            }
        });
        
        // Refresh Select2 if it's initialized
        if ($('#loan_select').data('select2')) {
            $('#loan_select').trigger('change');
        }
    } catch (error) {
        console.error('Error updating loan select:', error);
    }
}

function updateSummaryTable(loans) {
    const tbody = document.querySelector('#loansTable tbody');
    tbody.innerHTML = '';

    if (!loans || !Array.isArray(loans)) {
        console.error('Invalid loans data:', loans);
        return;
    }

    loans.forEach(loan => {
        const row = document.createElement('tr');
        
        // Format dates
        const startDate = new Date(loan.start_date);
        const dueDate = new Date(loan.due_date);
        const today = new Date();
        today.setHours(0, 0, 0, 0); // Reset time part to compare dates only
        
        const formattedStartDate = startDate.toLocaleDateString();
        const formattedDueDate = dueDate.toLocaleDateString();
        
        // Check if the loan is overdue
        const isOverdue = dueDate < today && loan.unpaid_balance > 0;
        const dueDateClass = isOverdue ? 'text-danger fw-bold' : '';
        
        // Add data attributes for search
        row.setAttribute('data-borrower', loan.borrower_name.toLowerCase());
        
        row.innerHTML = `
            <td><a href="/client/${loan.id}" class="text-primary">${loan.borrower_name}</a></td>
            <td>₱${loan.principal_amount.toFixed(2)}</td>
            <td>${loan.term_months} months</td>
            <td>${loan.payment_frequency}</td>
            <td>${loan.number_of_payments}</td>
            <td>₱${loan.payment_per_period.toFixed(2)}</td>
            <td>₱${loan.total_collectible.toFixed(2)}</td>
            <td>₱${loan.payments_collected.toFixed(2)}</td>
            <td class="${loan.unpaid_balance > 0 ? 'text-danger' : 'text-success'}">
                ₱${loan.unpaid_balance.toFixed(2)}
            </td>
            <td>${formattedStartDate}</td>
            <td class="${dueDateClass}">${formattedDueDate}</td>
            <td>
                <button class="btn btn-sm btn-danger" onclick="deleteLoan(${loan.id})">Delete</button>
            </td>
        `;
        tbody.appendChild(row);
    });
}

function updateTotalStats(data) {
    const totalPrincipal = data.reduce((sum, loan) => sum + loan.principal_amount, 0);
    const totalCollectible = data.reduce((sum, loan) => sum + loan.total_collectible, 0);
    const totalCollected = data.reduce((sum, loan) => sum + loan.payments_collected, 0);
    const totalOutstanding = data.reduce((sum, loan) => {
        const loanOutstanding = loan.total_collectible - loan.payments_collected;
        return sum + (loanOutstanding > 0 ? loanOutstanding : 0);
    }, 0);

    // Format the values with currency symbol and 2 decimal places
    const formattedValues = {
        principal: `₱${totalPrincipal.toFixed(2)}`,
        collectible: `₱${totalCollectible.toFixed(2)}`,
        collected: `₱${totalCollected.toFixed(2)}`,
        outstanding: `₱${totalOutstanding.toFixed(2)}`
    };

    // Update all summary sections
    document.querySelectorAll('.summary-section').forEach(section => {
        if (section.querySelector('.summary-total-principal')) {
            section.querySelector('.summary-total-principal').textContent = formattedValues.principal;
            section.querySelector('.summary-total-collectible').textContent = formattedValues.collectible;
            section.querySelector('.summary-total-collected').textContent = formattedValues.collected;
            section.querySelector('.summary-outstanding').textContent = formattedValues.outstanding;
        }
    });
}

function updatePaginationUI(data) {
    totalPages = data.pages;
    totalItems = data.total;
    
    // Update page info
    document.getElementById('pageInfo').textContent = `Page ${data.current_page} of ${totalPages}`;
    
    // Update showing count
    const startItem = ((data.current_page - 1) * data.per_page) + 1;
    const endItem = Math.min(startItem + data.per_page - 1, totalItems);
    document.getElementById('showingCount').textContent = `${startItem}-${endItem}`;
    document.getElementById('totalCount').textContent = totalItems;
    
    // Update previous/next buttons
    document.getElementById('prevPage').classList.toggle('disabled', !data.has_prev);
    document.getElementById('nextPage').classList.toggle('disabled', !data.has_next);
}

function formatDate(dateString) {
    if (!dateString) return '';
    const date = new Date(dateString);
    return date.toLocaleDateString('en-PH', {
        year: 'numeric',
        month: 'short',
        day: 'numeric'
    });
}

async function editLoan(loanId) {
    try {
        const response = await fetch(`/api/loans/${loanId}`);
        const loan = await response.json();
        
        // Populate the edit form
        document.getElementById('edit_loan_id').value = loan.id;
        document.getElementById('edit_borrower_name').value = loan.borrower_name;
        document.getElementById('edit_principal_amount').value = loan.principal_amount;
        document.getElementById('edit_term_months').value = loan.term_months;
        document.getElementById('edit_payment_frequency').value = loan.payment_frequency;
        document.getElementById('edit_number_of_payments').value = loan.number_of_payments;
        document.getElementById('edit_payment_per_period').value = loan.payment_per_period;
        document.getElementById('edit_start_date').value = loan.start_date.split('T')[0];
        document.getElementById('edit_due_date').value = loan.due_date.split('T')[0];
        
        // Show the modal
        new bootstrap.Modal(document.getElementById('editLoanModal')).show();
    } catch (error) {
        console.error('Error:', error);
        alert('Error loading loan details');
    }
}

async function handleEditLoanSubmit() {
    const loanId = document.getElementById('edit_loan_id').value;
    
    const formData = {
        borrower_name: document.getElementById('edit_borrower_name').value,
        principal_amount: parseFloat(document.getElementById('edit_principal_amount').value),
        term_months: parseInt(document.getElementById('edit_term_months').value),
        payment_frequency: document.getElementById('edit_payment_frequency').value,
        number_of_payments: parseInt(document.getElementById('edit_number_of_payments').value),
        payment_per_period: parseFloat(document.getElementById('edit_payment_per_period').value),
        start_date: document.getElementById('edit_start_date').value,
        due_date: document.getElementById('edit_due_date').value
    };
    
    try {
        const response = await fetch(`/api/loans/${loanId}`, {
            method: 'PUT',
            headers: {
                'Content-Type': 'application/json'
            },
            body: JSON.stringify(formData)
        });
        
        if (response.ok) {
            // Close modal and refresh data
            bootstrap.Modal.getInstance(document.getElementById('editLoanModal')).hide();
            updateData();
        } else {
            const errorData = await response.json();
            alert('Error updating loan: ' + (errorData.error || 'Unknown error'));
        }
    } catch (error) {
        console.error('Error:', error);
        alert('Error updating loan');
    }
}

async function deleteLoan(loanId) {
    if (!confirm('Are you sure you want to delete this loan? This will also delete all associated payments.')) {
        return;
    }
    
    try {
        const response = await fetch(`/api/loans/${loanId}`, {
            method: 'DELETE'
        });
        
        if (response.ok) {
            updateData();
        } else {
            const errorData = await response.json();
            alert('Error deleting loan: ' + (errorData.error || 'Unknown error'));
        }
    } catch (error) {
        console.error('Error:', error);
        alert('Error deleting loan');
    }
}

async function updateSummaryStats() {
    try {
        const dateInput = document.getElementById('summaryDate');
        if (!dateInput) {
            console.warn('Summary date input not found');
            return;
        }
        
        const date = dateInput.value;
        console.log('Fetching summary stats for date:', date);
        
        const response = await fetch(`/api/summary/stats?date=${date}`);
        
        if (!response.ok) {
            const errorText = await response.text();
            console.error('Error response:', errorText);
            throw new Error(`HTTP error! status: ${response.status}`);
        }
        
        const data = await response.json();
        console.log('Summary stats response:', data);
        
        // Helper function to safely update element text
        const updateElement = (id, value) => {
            const el = document.getElementById(id);
            if (el) {
                el.textContent = value;
            } else {
                console.warn(`Element with ID '${id}' not found`);
            }
        };
        
        // Update the UI with the fetched data
        updateElement('totalPaymentsToday', `₱${parseFloat(data.total_payments || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`);
        updateElement('numberOfPayments', data.payment_count || 0);
        updateElement('averagePayment', `₱${parseFloat(data.average_payment || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`);
        updateElement('totalOutstanding', `₱${parseFloat(data.total_outstanding || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`);
        
    } catch (error) {
        console.error('Error in updateSummaryStats:', error);
        // Show a user-friendly error message
        const errorMessage = error.message || 'Failed to load summary statistics';
        alert(`Error: ${errorMessage}. Please check the console for more details.`);
    }
}

// Call updateSummaryStats when the date changes
document.addEventListener('DOMContentLoaded', function() {
    const summaryDate = document.getElementById('summaryDate');
    if (summaryDate) {
        // Set default date to today if not set
        if (!summaryDate.value) {
            const today = new Date().toISOString().split('T')[0];
            summaryDate.value = today;
        }
        
        // Update stats when date changes
        summaryDate.addEventListener('change', function() {
            updateSummaryStats();
        });
        
        // Initial stats update
        updateSummaryStats();
    }
    
    // Also update stats when the page loads
    updateSummaryStats();
});

function filterLoans() {
    // Reset to first page when searching
    currentPage = 1;
    // Trigger updateData which will include the search term in the request
    updateData();
}

async function exportLoansToCSV() {
    try {
        // Show loading state
        const exportBtn = document.getElementById('exportLoans');
        const originalText = exportBtn.innerHTML;
        exportBtn.disabled = true;
        exportBtn.innerHTML = '<span class="spinner-border spinner-border-sm" role="status" aria-hidden="true"></span> Exporting...';
        
        // Get the current search and filter values
        const searchTerm = document.getElementById('searchLoans').value;
        const timeFilter = document.getElementById('timeFilter').value;
        
        // Build the export URL with current filters
        let exportUrl = '/api/loans/export';
        const params = new URLSearchParams();
        
        if (searchTerm) params.append('search', searchTerm);
        if (timeFilter && timeFilter !== 'all') params.append('time_filter', timeFilter);
        
        if (params.toString()) {
            exportUrl += `?${params.toString()}`;
        }
        
        // Trigger the download
        const response = await fetch(exportUrl);
        if (!response.ok) {
            throw new Error('Failed to export loans');
        }
        
        const blob = await response.blob();
        const url = window.URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `loans_export_${new Date().toISOString().split('T')[0]}.csv`;
        document.body.appendChild(a);
        a.click();
        window.URL.revokeObjectURL(url);
        a.remove();
        
    } catch (error) {
        console.error('Export failed:', error);
        alert('Failed to export loans. Please try again.');
    } finally {
        // Reset button state
        const exportBtn = document.getElementById('exportLoans');
        if (exportBtn) {
            exportBtn.disabled = false;
            exportBtn.innerHTML = '<i class="bi bi-download"></i> Export to CSV';
        }
    }
}