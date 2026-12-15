from pymongo import MongoClient
from backend.app.config import MONGODB_URI, MONGODB_DATABASE

client = MongoClient(MONGODB_URI)
database = client[MONGODB_DATABASE]
