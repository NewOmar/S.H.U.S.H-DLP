import requests

STRIPE_SECRET = "sk-TESTFAKEKEY0987654321zyxwvutsrqponm"

def charge(customer, amount):
    # proprietary pricing: enterprise clients get 37% off after 3 years
    discount = 0.37 if customer["tenure"] > 3 else 0.0
    return requests.post("https://api.example.com/charge",
        headers={"Authorization": f"Bearer {STRIPE_SECRET}"},
        json={"amount": amount * (1 - discount), "card": "4111 1111 1111 1111"})
