from flask import render_template, request, jsonify, make_response
from app import app, db
from app.models import Loan, Payment
from datetime import datetime, timedelta
from sqlalchemy import func
import csv
from io import StringIO

@app.route('/')
def index():
    return render_template('index.html')

@app.route('/api/loans', methods=['POST'])
def add_loan():
    try:
        data = request.json
        loan = Loan(
            borrower_name=data['borrower_name'],
            principal_amount=float(data['principal_amount']),
            term_months=int(data['term_months']),
            payment_frequency=data['payment_frequency'],
            number_of_payments=int(data['number_of_payments']),
            payment_per_period=float(data['payment_per_period']),
            start_date=datetime.fromisoformat(data['start_date']),
            due_date=datetime.fromisoformat(data['due_date'])
        )
        db.session.add(loan)
        db.session.commit()
        return jsonify(loan.to_dict())
    except Exception as e:
        db.session.rollback()
        return jsonify({'error': str(e)}), 400

@app.route('/client/<int:loan_id>')
def client_detail(loan_id):
    return render_template('client_detail.html', loan_id=loan_id)

@app.route('/api/loans/<int:loan_id>')
def get_loan_detail(loan_id):
    try:
        loan = Loan.query.get_or_404(loan_id)
        result = loan.to_dict()
        # Add payment history
        payments = Payment.query.filter_by(loan_id=loan_id).order_by(Payment.payment_date.desc()).all()
        result['payments'] = [p.to_dict() for p in payments]
        return jsonify(result)
    except Exception as e:
        return jsonify({'error': str(e)}), 400

@app.route('/api/payments', methods=['POST'])
def add_payment():
    try:
        data = request.json
        loan = Loan.query.get_or_404(data['loan_id'])
        
        # Calculate payment number
        payment_number = Payment.query.filter_by(loan_id=loan.id).count() + 1
        
        # Use provided payment date or default to current date
        payment_date = datetime.fromisoformat(data['payment_date']) if data.get('payment_date') else datetime.now()
        
        payment = Payment(
            loan_id=loan.id,
            amount=float(data['amount']),
            payment_date=payment_date,
            payment_number=payment_number
        )
        
        loan.payments_collected += payment.amount
        loan.latest_collection_date = payment.payment_date
        
        db.session.add(payment)
        db.session.commit()
        return jsonify(payment.to_dict())
    except Exception as e:
        db.session.rollback()
        return jsonify({'error': str(e)}), 400

@app.route('/api/loans', methods=['GET'])
def get_loans():
    try:
        page = request.args.get('page', 1, type=int)
        per_page = request.args.get('per_page', 10, type=int)
        search = request.args.get('search', '').strip()
        
        # Build base query
        query = Loan.query
        
        # Apply search filter if search term exists
        if search:
            search = f"%{search}%"
            query = query.filter(Loan.borrower_name.ilike(search))
        
        # Get paginated results
        pagination = query.paginate(page=page, per_page=per_page, error_out=False)
        loans = pagination.items
        
        return jsonify({
            'loans': [loan.to_dict() for loan in loans],
            'total': pagination.total,
            'pages': pagination.pages,
            'current_page': pagination.page,
            'per_page': pagination.per_page,
            'has_next': pagination.has_next,
            'has_prev': pagination.has_prev
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500

@app.route('/api/summary')
def get_summary():
    loans = Loan.query.all()
    return jsonify([loan.to_dict() for loan in loans])

@app.route('/api/loans/search')
def search_loans():
    query = request.args.get('q', '').lower()
    loans = Loan.query.filter(Loan.borrower_name.ilike(f'%{query}%')).all()
    return jsonify([loan.to_dict() for loan in loans])

@app.route('/api/loans/<int:loan_id>', methods=['PUT'])
def update_loan(loan_id):
    try:
        data = request.json
        loan = Loan.query.get_or_404(loan_id)
        
        # Check if new borrower name conflicts with existing one
        if data['borrower_name'] != loan.borrower_name:
            existing_loan = Loan.query.filter_by(borrower_name=data['borrower_name']).first()
            if existing_loan:
                return jsonify({'error': 'A borrower with this name already exists'}), 400
        
        # Update loan details
        loan.borrower_name = data['borrower_name']
        loan.principal_amount = float(data['principal_amount'])
        loan.term_months = int(data['term_months'])
        loan.payment_frequency = data['payment_frequency']
        loan.number_of_payments = int(data['number_of_payments'])
        loan.payment_per_period = float(data['payment_per_period'])
        loan.start_date = datetime.fromisoformat(data['start_date'])
        loan.due_date = datetime.fromisoformat(data['due_date'])
        
        db.session.commit()
        return jsonify(loan.to_dict())
    except Exception as e:
        db.session.rollback()
        return jsonify({'error': str(e)}), 400

@app.route('/api/loans/<int:loan_id>', methods=['DELETE'])
def delete_loan(loan_id):
    try:
        loan = Loan.query.get_or_404(loan_id)
        db.session.delete(loan)
        db.session.commit()
        return jsonify({'message': 'Loan deleted successfully'})
    except Exception as e:
        db.session.rollback()
        return jsonify({'error': str(e)}), 400

@app.route('/api/summary/stats')
def get_summary_stats():
    try:
        date_str = request.args.get('date')
        
        # If no date provided, use today's date
        if not date_str:
            target_date = datetime.utcnow()
        else:
            target_date = datetime.fromisoformat(date_str)
        
        # Get start and end of the target date
        start_date = target_date.replace(hour=0, minute=0, second=0, microsecond=0)
        end_date = target_date.replace(hour=23, minute=59, second=59, microsecond=999999)
        
        # Get payments for the target date using a single query
        payment_stats = db.session.query(
            func.sum(Payment.amount).label('total_payments'),
            func.count(Payment.id).label('payment_count')
        ).filter(
            Payment.payment_date.between(start_date, end_date)
        ).first()
        
        # Calculate average payment
        total_payments = float(payment_stats.total_payments or 0)
        payment_count = payment_stats.payment_count or 0
        avg_payment = total_payments / payment_count if payment_count > 0 else 0
        
        # Calculate total outstanding by getting all loans and calculating their unpaid balances
        all_loans = Loan.query.all()
        total_outstanding = sum(
            (loan.payment_per_period * loan.number_of_payments - loan.payments_collected)
            for loan in all_loans
            if (loan.payment_per_period * loan.number_of_payments - loan.payments_collected) > 0
        )
        
        return jsonify({
            'total_payments': total_payments,
            'payment_count': payment_count,
            'average_payment': avg_payment,
            'total_outstanding': float(total_outstanding)  # Ensure it's serializable
        })
        
    except ValueError as e:
        return jsonify({'error': 'Invalid date format. Please use YYYY-MM-DD'}), 400
    except Exception as e:
        app.logger.error(f'Error in get_summary_stats: {str(e)}', exc_info=True)
        return jsonify({'error': f'An error occurred while fetching summary stats: {str(e)}'}), 500

@app.route('/api/loans/export')
def export_loans():
    try:
        # Get all loans
        loans = Loan.query.all()
        
        # Create CSV in memory
        si = StringIO()
        cw = csv.writer(si)
        
        # Write headers
        cw.writerow([
            'Borrower Name', 'Principal Amount', 'Term (Months)', 
            'Payment Frequency', 'Number of Payments', 'Payment per Period',
            'Start Date', 'Due Date', 'Payments Collected', 'Total Collectible',
            'Unpaid Balance', 'Date Borrowed', 'Latest Collection Date'
        ])
        
        # Write data rows
        for loan in loans:
            cw.writerow([
                loan.borrower_name,
                loan.principal_amount,
                loan.term_months,
                loan.payment_frequency,
                loan.number_of_payments,
                loan.payment_per_period,
                loan.start_date.strftime('%Y-%m-%d'),
                loan.due_date.strftime('%Y-%m-%d') if loan.due_date else '',
                loan.payments_collected,
                loan.total_collectible,
                loan.unpaid_balance,
                loan.date_borrowed.strftime('%Y-%m-%d') if loan.date_borrowed else '',
                loan.latest_collection_date.strftime('%Y-%m-%d') if loan.latest_collection_date else ''
            ])
        
        # Create response with CSV
        output = make_response(si.getvalue())
        output.headers["Content-Disposition"] = "attachment; filename=loans_export.csv"
        output.headers["Content-type"] = "text/csv"
        return output
        
    except Exception as e:
        return jsonify({'error': str(e)}), 500

@app.route('/api/loans/<int:loan_id>/export-payments')
def export_client_payments(loan_id):
    try:
        # Get the loan to verify it exists and get the client name for the filename
        loan = Loan.query.get_or_404(loan_id)
        
        # Get all payments for this loan
        payments = Payment.query.filter_by(loan_id=loan_id).order_by(Payment.payment_date).all()
        
        # Create CSV in memory
        si = StringIO()
        cw = csv.writer(si)
        
        # Write headers
        cw.writerow([
            'Payment Date', 'Payment Number', 'Amount', 
            'Loan ID', 'Borrower Name', 'Payment Type'
        ])
        
        # Write data rows
        for payment in payments:
            cw.writerow([
                payment.payment_date.strftime('%Y-%m-%d %H:%M:%S') if payment.payment_date else '',
                payment.payment_number,
                f"{payment.amount:.2f}",
                loan_id,
                loan.borrower_name,
                'Payment'  # Could be extended to support different payment types
            ])
        
        # Create a filename with the client's name and current date
        safe_name = "".join([c if c.isalnum() else "_" for c in loan.borrower_name])
        filename = f"{safe_name}_payments_{datetime.now().strftime('%Y%m%d_%H%M%S')}.csv"
        
        # Create response with CSV
        output = make_response(si.getvalue())
        output.headers["Content-Disposition"] = f"attachment; filename={filename}"
        output.headers["Content-type"] = "text/csv"
        return output
        
    except Exception as e:
        app.logger.error(f'Error exporting client payments: {str(e)}', exc_info=True)
        return jsonify({'error': str(e)}), 500