from app import db
from datetime import datetime
from sqlalchemy import UniqueConstraint

class Transaction(db.Model):
    id = db.Column(db.Integer, primary_key=True)
    person_name = db.Column(db.String(100), nullable=False)
    amount = db.Column(db.Float, nullable=False)
    transaction_type = db.Column(db.String(20), nullable=False)  # 'lent' or 'collected'
    date = db.Column(db.DateTime, nullable=False, default=datetime.utcnow)

    def to_dict(self):
        return {
            'id': self.id,
            'person_name': self.person_name,
            'amount': self.amount,
            'transaction_type': self.transaction_type,
            'date': self.date.isoformat()
        }

class Loan(db.Model):
    id = db.Column(db.Integer, primary_key=True)
    borrower_name = db.Column(db.String(100), nullable=False, unique=True)
    principal_amount = db.Column(db.Float, nullable=False)
    term_months = db.Column(db.Integer, nullable=False)
    payment_frequency = db.Column(db.String(20), nullable=False)  # 'weekly', 'monthly', etc.
    number_of_payments = db.Column(db.Integer, nullable=False)
    payment_per_period = db.Column(db.Float, nullable=False)
    start_date = db.Column(db.DateTime, nullable=False)
    due_date = db.Column(db.DateTime, nullable=False)
    payments_collected = db.Column(db.Float, default=0.0)
    date_borrowed = db.Column(db.DateTime, nullable=False, default=datetime.utcnow)
    latest_collection_date = db.Column(db.DateTime)

    # Add relationship to cascade delete payments when loan is deleted
    payments = db.relationship('Payment', cascade='all, delete-orphan', lazy=True)

    @property
    def total_collectible(self):
        return self.payment_per_period * self.number_of_payments

    @property
    def unpaid_balance(self):
        return self.total_collectible - self.payments_collected

    def to_dict(self):
        return {
            'id': self.id,
            'borrower_name': self.borrower_name,
            'principal_amount': self.principal_amount,
            'term_months': self.term_months,
            'payment_frequency': self.payment_frequency,
            'number_of_payments': self.number_of_payments,
            'payment_per_period': self.payment_per_period,
            'start_date': self.start_date.isoformat(),
            'due_date': self.due_date.isoformat(),
            'payments_collected': self.payments_collected,
            'total_collectible': self.total_collectible,
            'unpaid_balance': self.unpaid_balance,
            'date_borrowed': self.date_borrowed.isoformat() if self.date_borrowed else None,
            'latest_collection_date': self.latest_collection_date.isoformat() if self.latest_collection_date else None
        }

class Payment(db.Model):
    id = db.Column(db.Integer, primary_key=True)
    loan_id = db.Column(db.Integer, db.ForeignKey('loan.id'), nullable=False)
    amount = db.Column(db.Float, nullable=False)
    payment_date = db.Column(db.DateTime, nullable=False, default=datetime.utcnow)
    payment_number = db.Column(db.Integer, nullable=False)

    def to_dict(self):
        return {
            'id': self.id,
            'loan_id': self.loan_id,
            'amount': self.amount,
            'payment_date': self.payment_date.isoformat(),
            'payment_number': self.payment_number
        }