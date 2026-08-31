import os
from dotenv import load_dotenv
from sqlalchemy import create_engine
import pandas as pd

load_dotenv(os.path.join("..", ".env"))          # Load .env from repo root
engine = create_engine(os.environ["DIRECT_URL"]) # Connect to your Supabase DB
df = pd.read_sql(
    'SELECT COUNT(*) FROM "FightResults" WHERE "fighter1PreElo" IS NOT NULL',
    engine
)
print(df)