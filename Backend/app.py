import os
from flask import Flask, request, jsonify
from flask_cors import CORS
from flask_jwt_extended import JWTManager, create_access_token, jwt_required, get_jwt_identity
from datetime import datetime, timedelta
from dotenv import load_dotenv # We will load environment variables here
from models import db, User, Transaction

# Load environment variables from .env file
load_dotenv()

app = Flask(__name__)

# Configuration
app.config['SQLALCHEMY_DATABASE_URI'] = os.getenv('DATABASE_URL', 'sqlite:///finance.db')
app.config['SQLALCHEMY_TRACK_MODIFICATIONS'] = False
app.config['JWT_SECRET_KEY'] = os.getenv('SECRET_KEY', 'fallback-super-secret-key')
app.config['JWT_ACCESS_TOKEN_EXPIRES'] = timedelta(days=1)

# Initialize Extensions
CORS(app)  # Allows our frontend to make API calls to this backend
db.init_app(app)
jwt = JWTManager(app)

# Create database tables automatically if they don't exist
with app.app_context():
    db.create_all()

# --- AUTHENTICATION ROUTES ---

@app.route('/api/auth/signup', methods=['POST'])
def signup():
    data = request.get_json()
    username = data.get('username')
    password = data.get('password')

    if not username or not password:
        return jsonify({"error": "Username and password are required"}), 400

    if User.query.filter_by(username=username).first():
        return jsonify({"error": "Username already exists"}), 400

    new_user = User(username=username)
    new_user.set_password(password)
    
    db.session.add(new_user)
    db.session.commit()

    return jsonify({"message": "User registered successfully"}), 201


@app.route('/api/auth/login', methods=['POST'])
def login():
    data = request.get_json()
    username = data.get('username')
    password = data.get('password')

    user = User.query.filter_by(username=username).first()

    if not user or not user.check_password(password):
        return jsonify({"error": "Invalid username or password"}), 401

    # Generate JWT token containing the user's ID
    access_token = create_access_token(identity=str(user.id))
    return jsonify({"token": access_token, "username": user.username}), 200


# --- TRANSACTION ROUTES ---

@app.route('/api/transactions', methods=['POST'])
@jwt_required()
def add_transaction():
    current_user_id = get_jwt_identity()
    data = request.get_json()

    try:
        amount = float(data.get('amount'))
        trans_type = data.get('type')  # 'income' or 'expense'
        category = data.get('category')
        description = data.get('description', '')
        date_str = data.get('date')

        # Parse date if provided, otherwise default to today
        if date_str:
            date_obj = datetime.strptime(date_str, '%Y-%m-%d').date()
        else:
            date_obj = datetime.utcnow().date()

        if trans_type not in ['income', 'expense']:
            return jsonify({"error": "Type must be 'income' or 'expense'"}), 400

        new_transaction = Transaction(
            user_id=current_user_id,
            amount=amount,
            type=trans_type,
            category=category,
            description=description,
            date=date_obj
        )

        db.session.add(new_transaction)
        db.session.commit()

        return jsonify(new_transaction.to_dict()), 201

    except (ValueError, TypeError):
        return jsonify({"error": "Invalid data format or missing values"}), 400


@app.route('/api/transactions', methods=['GET'])
@jwt_required()
def get_transactions():
    current_user_id = get_jwt_identity()
    
    # Optional date filtering query parameters: ?start_date=YYYY-MM-DD&end_date=YYYY-MM-DD
    start_date = request.args.get('start_date')
    end_date = request.args.get('end_date')

    query = Transaction.query.filter_by(user_id=current_user_id)

    if start_date:
        query = query.filter(Transaction.date >= datetime.strptime(start_date, '%Y-%m-%d').date())
    if end_date:
        query = query.filter(Transaction.date <= datetime.strptime(end_date, '%Y-%m-%d').date())

    # Order by newest transaction first
    transactions = query.order_by(Transaction.date.desc()).all()
    
    return jsonify([t.to_dict() for t in transactions]), 200


@app.route('/api/transactions/<int:transaction_id>', methods=['DELETE'])
@jwt_required()
def delete_transaction(transaction_id):
    current_user_id = get_jwt_identity()
    
    transaction = Transaction.query.filter_by(id=transaction_id, user_id=current_user_id).first()

    if not transaction:
        return jsonify({"error": "Transaction not found or unauthorized"}), 404

    db.session.delete(transaction)
    db.session.commit()

    return jsonify({"message": "Transaction deleted successfully"}), 200


if __name__ == '__main__':
    app.run(debug=True, port=5000)