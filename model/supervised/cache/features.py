import pandas as pd
from model.supervised.cache.data import load_raw


data = load_raw()

ALL_INFO = pd.DataFrame(data)

ALL_INFO.to_excel("all_info.xlsx", index=False)


# def seperate_fightResults(df):
    

