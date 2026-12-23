# 💰 SpendWise AI – Smart Expense Tracker

**SpendWise AI** is an intelligent expense management application designed to help users track expenses, manage budgets, analyze spending habits, and make smarter financial decisions using AI-powered features.

## 🚀 Features

- **Expense Management:** Add, edit, delete, and track daily transactions.
- **AI Financial Assistant:** Get answers to personal finance and expense-related questions.
- **Expense Prediction:** Analyze spending patterns and predict future expenses.
- **Receipt Scanner:** Extract transaction details from uploaded receipts.
- **Budget Management:** Set budgets and monitor spending.
- **Analytics & Reports:** Visualize income, expenses, and financial trends.
- **Dashboard:** View financial summaries and transaction history.

## 🛠️ Tech Stack

### Frontend
- Next.js
- React.js
- TypeScript
- CSS

### Backend
- Python
- FastAPI
- REST APIs
- SQLite

### AI & Other Technologies
- AI/LLM integration
- Receipt processing
- Data analytics

## 📂 Project Structure

```text
SpendWise-AI/
├── backend/
│   ├── app/
│   │   ├── main.py
│   │   ├── config.py
│   │   ├── database.py
│   │   ├── models.py
│   │   ├── schemas.py
│   │   ├── security.py
│   │   ├── services/
│   │   └── seed.py
│   ├── tests/
│   └── requirements.txt
│
├── frontend/
│   ├── src/
│   ├── public/
│   ├── package.json
│   └── ...
│
├── docker-compose.yml
├── .gitignore
└── README.md
```

## ⚙️ Installation & Setup

### 1. Clone the Repository

```bash
git clone https://github.com/ankitpathak1926-stack/SpendWise-AI.git
cd SpendWise-AI
```

### 2. Backend Setup

```bash
cd backend
python -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
```

Configure your environment variables using the provided `.env.example` file. Add your own credentials where required.

Start the backend:

```bash
uvicorn app.main:app --reload --port 8000
```

Backend URL: `http://localhost:8000`

API Documentation: `http://localhost:8000/docs`

### 3. Frontend Setup

Open another terminal:

```bash
cd frontend
npm install
npm run dev
```

Frontend URL: `http://localhost:3000`

## 🔐 Environment Variables

Create a `.env` file using `.env.example` as a reference.

Add the required database, authentication, CORS, and AI provider configuration.

**Never upload real API keys, passwords, or secret credentials to GitHub.**

## 🎯 Project Objective

The main objective of SpendWise AI is to simplify personal financial management by combining expense tracking, data analytics, and AI-powered financial insights in one platform.

## 👨‍💻 Developer

**Ankit Pathak**

MCA Student | KIET University

GitHub: [ankitpathak1926-stack](https://github.com/ankitpathak1926-stack)

## 📄 License

This project is developed for educational and learning purposes.
