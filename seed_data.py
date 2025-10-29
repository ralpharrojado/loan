from app import app, db
from app.models import Loan, Payment
from datetime import datetime, timedelta
import random
import names  # you'll need to pip install names

def seed_database():
    # Clear existing data
    Payment.query.delete()
    Loan.query.delete()
    db.session.commit()
    
    # Common loan parameters
    frequencies = ['daily', 'weekly', 'monthly']
    principal_ranges = (5000, 50000)  # Range for principal amount
    term_ranges = (3, 12)  # Range for term in months
    interest_rates = (0.05, 0.15)  # 5% to 15% interest rate
    
    # Generate 50 loans
    for _ in range(50):
        # Generate random loan details
        principal = round(random.uniform(*principal_ranges), 2)
        term_months = random.randint(*term_ranges)
        payment_frequency = random.choice(frequencies)
        interest_rate = random.uniform(*interest_rates)
        
        # Calculate number of payments based on frequency
        payments_per_month = {'daily': 30, 'weekly': 4, 'monthly': 1}
        number_of_payments = term_months * payments_per_month[payment_frequency]
        
        # Calculate payment amount (principal + interest) / number of payments
        total_amount = principal * (1 + interest_rate)
        payment_per_period = round(total_amount / number_of_payments, 2)
        
        # Generate random dates
        start_date = datetime.now() - timedelta(days=random.randint(30, 180))
        due_date = start_date + timedelta(days=term_months * 30)
        
        # Create loan
        loan = Loan(
            borrower_name=names.get_full_name(),
            principal_amount=principal,
            term_months=term_months,
            payment_frequency=payment_frequency,
            number_of_payments=number_of_payments,
            payment_per_period=payment_per_period,
            start_date=start_date,
            due_date=due_date,
            payments_collected=0
        )
        db.session.add(loan)
        db.session.commit()
        
        # Generate some random payments for this loan
        num_payments = random.randint(1, number_of_payments)
        total_collected = 0
        
        for payment_num in range(1, num_payments + 1):
            payment_date = start_date + timedelta(days=payment_num * (term_months * 30 / number_of_payments))
            
            # Some variation in payment amounts
            amount = payment_per_period * random.uniform(0.9, 1.1)
            amount = round(amount, 2)
            total_collected += amount
            
            payment = Payment(
                loan_id=loan.id,
                amount=amount,
                payment_date=payment_date,
                payment_number=payment_num
            )
            db.session.add(payment)
        
        # Update loan with collected payments
        loan.payments_collected = total_collected
        loan.latest_collection_date = payment_date if num_payments > 0 else None
        db.session.commit()

if __name__ == '__main__':
    with app.app_context():
        seed_database()
        print("Database seeded successfully!")
