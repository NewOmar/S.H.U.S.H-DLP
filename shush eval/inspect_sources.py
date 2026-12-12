
from datasets import load_dataset

sources = [
    ("ai4privacy/pii-masking-400k", None),
    ("Yale-LILY/aeslc", None),
]

for name, config in sources:
    print("\n" + "=" * 80)
    print("DATASET:", name)
    print("=" * 80)

    try:
        ds = load_dataset(name)

        for split_name, split_data in ds.items():
            print(f"\nSplit: {split_name}")
            print("Rows:", len(split_data))
            print("Columns:", split_data.column_names)

            for i in range(min(2, len(split_data))):
                print(f"\nSample {i + 1}:")
                print(split_data[i])

    except Exception as e:
        print("\nERROR:", repr(e))
