from vercel import Vercel
from app import app

vercel = Vercel(app)
vercel.handler = app