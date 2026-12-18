// Restaurant menus for Puducherry: 31 restaurants, their most-listed dishes and prices.
// Source: the team's menu dataset (Sanjay's crawler of public magicpin menus, file all_menus.txt,
// Dec 2026). Addresses and map positions come from the same dataset. A dish listed twice
// with prices ₹1 apart is kept once. Prices are online-menu prices; dine-in can differ.
// Generated from all_menus.txt + puducherry_city_menus.json: edit the source files, not by hand.
export const MENUS_SOURCE = 'Public online menus (magicpin), collected Dec 2026'
export const MENUS_UPDATED = '2026-12-17'

export const restaurantMenus = [
 {
  "place_id": "white_town_bistro_restaurant",
  "name": "Bistro Restaurant",
  "zone": "White Town",
  "address": "The Richmond Hotel, 12, Labourdannis Street, White Town, Puducherry",
  "lat": 11.927961,
  "lng": 79.832237,
  "cuisines": [
   "North Indian",
   "Continental",
   "American",
   "Seafood"
  ],
  "cost_for_two": 700,
  "rating": 4,
  "source_url": "https://magicpin.in/Puducherry/White-Town/Restaurant/Bistro-Restaurant/store/34c679/menu",
  "dishes": [
   {
    "name": "Mushroom Pepper Fry",
    "price": 160,
    "veg": true,
    "category": "Veg Starters"
   },
   {
    "name": "Chilli Paneer",
    "price": 160,
    "veg": true,
    "category": "Veg Starters"
   },
   {
    "name": "Gobi 65",
    "price": 160,
    "veg": true,
    "category": "Veg Starters"
   },
   {
    "name": "Gobi Manchurian",
    "price": 160,
    "veg": true,
    "category": "Veg Starters"
   },
   {
    "name": "Baby Corn Salt And Pepper",
    "price": 160,
    "veg": true,
    "category": "Veg Starters"
   },
   {
    "name": "Barbeque Chicken Wings",
    "price": 270,
    "veg": false,
    "category": "Non Veg Starters"
   },
   {
    "name": "Mutton Sukka Fry",
    "price": 300,
    "veg": false,
    "category": "Non Veg Starters"
   },
   {
    "name": "Spicy Grilled Calamari",
    "price": 350,
    "veg": false,
    "category": "Non Veg Starters"
   },
   {
    "name": "Guntur Prawns",
    "price": 350,
    "veg": false,
    "category": "Non Veg Starters"
   },
   {
    "name": "Golden Fried Prawns",
    "price": 350,
    "veg": false,
    "category": "Non Veg Starters"
   }
  ]
 },
 {
  "place_id": "white_town_the_spot_pondicherry",
  "name": "The Spot, Pondicherry",
  "zone": "White Town",
  "address": "37, Dumas St, White Town, Puducherry",
  "lat": 11.925985,
  "lng": 79.833992,
  "cuisines": [
   "Sandwich",
   "Burger",
   "Italian",
   "Seafood"
  ],
  "cost_for_two": 400,
  "rating": 3.5,
  "source_url": "https://magicpin.in/Puducherry/White-Town/Restaurant/The-Spot,-Pondicherry/store/a010ac/menu",
  "dishes": [
   {
    "name": "Classic Waffle",
    "price": 180,
    "veg": true,
    "category": "Desserts"
   },
   {
    "name": "Marble Cake",
    "price": 180,
    "veg": true,
    "category": "Desserts"
   },
   {
    "name": "Pain Perdu (French Toast)",
    "price": 240,
    "veg": true,
    "category": "Desserts"
   },
   {
    "name": "Waffle With Caramelised Banana",
    "price": 250,
    "veg": true,
    "category": "Desserts"
   },
   {
    "name": "Lemon Tart",
    "price": 290,
    "veg": true,
    "category": "Desserts"
   },
   {
    "name": "Chocolate Sin",
    "price": 340,
    "veg": true,
    "category": "Desserts"
   },
   {
    "name": "Spaghetti Aglio E Olio",
    "price": 380,
    "veg": true,
    "category": "Pastas"
   },
   {
    "name": "Penna With Tomato Cheese Sauce",
    "price": 380,
    "veg": true,
    "category": "Pastas"
   },
   {
    "name": "Vegetable Lasagna",
    "price": 430,
    "veg": true,
    "category": "Pastas"
   },
   {
    "name": "Authentic Lasagne",
    "price": 480,
    "veg": false,
    "category": "Pastas"
   }
  ]
 },
 {
  "place_id": "white_town_dilliwaala6",
  "name": "#Dilliwaala6",
  "zone": "White Town",
  "address": "6, Rue De La Marine, White Town, Puducherry, White Town, Puducherry",
  "lat": 11.936331,
  "lng": 79.83433,
  "cuisines": [
   "North Indian",
   "Mughlai",
   "Chinese",
   "Street Food"
  ],
  "cost_for_two": 800,
  "rating": 4,
  "source_url": "https://magicpin.in/Puducherry/White-Town/Restaurant/Dilliwaala6/store/353634/menu",
  "dishes": [
   {
    "name": "Dahi",
    "price": 95,
    "veg": true,
    "category": "North Indian — Popular Items"
   },
   {
    "name": "Roasted Papad",
    "price": 105,
    "veg": true,
    "category": "Accompaniments"
   },
   {
    "name": "Mix Vegetable Raita",
    "price": 120,
    "veg": true,
    "category": "North Indian — Popular Items"
   },
   {
    "name": "Bhoondi Raita",
    "price": 120,
    "veg": true,
    "category": "North Indian — Popular Items"
   },
   {
    "name": "Green Salad",
    "price": 135,
    "veg": true,
    "category": "Accompaniments"
   },
   {
    "name": "Masala Papad",
    "price": 135,
    "veg": true,
    "category": "Accompaniments"
   },
   {
    "name": "Dal Tadka",
    "price": 275,
    "veg": true,
    "category": "North Indian — Popular Items"
   },
   {
    "name": "Dal Palak",
    "price": 300,
    "veg": true,
    "category": "North Indian — Popular Items"
   },
   {
    "name": "Dilli Ki Dal Makhani",
    "price": 320,
    "veg": true,
    "category": "North Indian — Popular Items"
   },
   {
    "name": "Navaratan Korma",
    "price": 320,
    "veg": true,
    "category": "North Indian — Popular Items"
   }
  ]
 },
 {
  "place_id": "white_town_food_fun",
  "name": "Food Fun",
  "zone": "White Town",
  "address": "Pondicherry Executive Inn, 1-A, Perumal Koil Street, White Town, Puducherry",
  "lat": 11.939949,
  "lng": 79.834375,
  "cuisines": [
   "North Indian",
   "Chinese",
   "Continental",
   "South Indian"
  ],
  "cost_for_two": 800,
  "rating": 4.9,
  "source_url": "https://magicpin.in/Puducherry/White-Town/Restaurant/Food-Fun/store/34c6a2/menu",
  "dishes": [
   {
    "name": "Crispy Fried Vegetable",
    "price": 220,
    "veg": true,
    "category": "Veg Starters"
   },
   {
    "name": "Green Peas Pepper Fry",
    "price": 220,
    "veg": true,
    "category": "Veg Starters"
   },
   {
    "name": "Chilli Baby Corn Dry",
    "price": 242,
    "veg": true,
    "category": "Veg Starters"
   },
   {
    "name": "Gobi Manchurian",
    "price": 242,
    "veg": true,
    "category": "Veg Starters"
   },
   {
    "name": "Baby Corn Pepper Salt",
    "price": 242,
    "veg": true,
    "category": "Veg Starters"
   },
   {
    "name": "Vegetable Cutlet",
    "price": 242,
    "veg": true,
    "category": "North Indian — Popular Items"
   },
   {
    "name": "Mushroom Pepper Fry",
    "price": 242,
    "veg": true,
    "category": "Veg Starters"
   },
   {
    "name": "Golden Fried Corn Kernels",
    "price": 242,
    "veg": true,
    "category": "Veg Starters"
   },
   {
    "name": "Paneer Pakoda",
    "price": 275,
    "veg": true,
    "category": "North Indian — Popular Items"
   },
   {
    "name": "Masala Fried Paneer",
    "price": 275,
    "veg": true,
    "category": "Veg Starters"
   }
  ]
 },
 {
  "place_id": "white_town_hotel_food_mubarak",
  "name": "Hotel Food Mubarak",
  "zone": "White Town",
  "address": "84, S.V Patel Salai, White Town, Puducherry",
  "lat": 11.940725,
  "lng": 79.833028,
  "cuisines": [
   "North Indian"
  ],
  "cost_for_two": 500,
  "rating": 4.2,
  "source_url": "https://magicpin.in/Puducherry/White-Town/Restaurant/Hotel-Food-Mubarak/store/34c694/menu",
  "dishes": [
   {
    "name": "Tandoori Chicken",
    "price": 80,
    "veg": false,
    "category": "Tandoori Starters"
   },
   {
    "name": "Hariayali Chicken",
    "price": 100,
    "veg": false,
    "category": "Tandoori Starters"
   },
   {
    "name": "Malai Chicken",
    "price": 100,
    "veg": false,
    "category": "Tandoori Starters"
   },
   {
    "name": "Gobi 65",
    "price": 120,
    "veg": true,
    "category": "Veg 65 Starters"
   },
   {
    "name": "Baby Corn 65",
    "price": 130,
    "veg": true,
    "category": "Veg 65 Starters"
   },
   {
    "name": "Paneer 65",
    "price": 140,
    "veg": true,
    "category": "Veg 65 Starters"
   },
   {
    "name": "Mushroom 65",
    "price": 140,
    "veg": true,
    "category": "Veg 65 Starters"
   },
   {
    "name": "Boneless Chicken 65",
    "price": 150,
    "veg": false,
    "category": "Non Veg 65 Starters"
   },
   {
    "name": "Fish 65",
    "price": 180,
    "veg": false,
    "category": "Non Veg 65 Starters"
   },
   {
    "name": "Prawns 65",
    "price": 220,
    "veg": false,
    "category": "Non Veg 65 Starters"
   }
  ]
 },
 {
  "place_id": "mudaliarpet_atherai_veg_restaurant",
  "name": "Atherai Veg Restaurant",
  "zone": "Mudaliarpet",
  "address": "D-117, 100 Feet Road, Ozhandai, Keerapalayam, Mudaliarpet, Puducherry",
  "lat": 11.916537,
  "lng": 79.809568,
  "cuisines": [
   "South Indian"
  ],
  "cost_for_two": 300,
  "rating": 4.3,
  "source_url": "https://magicpin.in/Puducherry/Mudaliarpet/Restaurant/Atherai-Veg-Restaurant/store/67c7a5/menu",
  "dishes": [
   {
    "name": "Kaara Chutney",
    "price": 40,
    "veg": true,
    "category": "Breakfast"
   },
   {
    "name": "Coconut Chutney",
    "price": 40,
    "veg": true,
    "category": "Breakfast"
   },
   {
    "name": "Idli Podi [2 Pieces]",
    "price": 74,
    "veg": true,
    "category": "South Indian — Popular Items"
   },
   {
    "name": "Sambar Idli [2 Pieces] And Gyook",
    "price": 74,
    "veg": true,
    "category": "South Indian — Popular Items"
   },
   {
    "name": "2 Poori Masala",
    "price": 74,
    "veg": true,
    "category": "Breakfast"
   },
   {
    "name": "Pongal",
    "price": 79,
    "veg": true,
    "category": "Breakfast"
   },
   {
    "name": "Masala Dosai",
    "price": 84,
    "veg": true,
    "category": "Breakfast"
   },
   {
    "name": "Podi Dosa",
    "price": 84,
    "veg": true,
    "category": "Breakfast"
   },
   {
    "name": "Onion Uttapam",
    "price": 89,
    "veg": true,
    "category": "Breakfast"
   },
   {
    "name": "Ghee Roast",
    "price": 97,
    "veg": true,
    "category": "Breakfast"
   }
  ]
 },
 {
  "place_id": "navarkulam_ambur_star_briyani",
  "name": "Ambur Star Briyani",
  "zone": "Navarkulam",
  "address": "ECR, 25, SH 49Near Shivaji Estate , Navarkulam, Puducherry",
  "lat": 11.955426,
  "lng": 79.823532,
  "cuisines": [
   "Biryani",
   "Mughlai",
   "Seafood",
   "Chinese"
  ],
  "cost_for_two": 300,
  "rating": 4.2,
  "source_url": "https://magicpin.in/Puducherry/Navarkulam/Restaurant/Ambur-Star-Briyani/store/37c666/menu",
  "dishes": [
   {
    "name": "Kaadai Pepper Fry",
    "price": 209,
    "veg": false,
    "category": "Chettinad Special"
   },
   {
    "name": "Mixed Veg Fried Rice",
    "price": 209,
    "veg": true,
    "category": "Rice And Noodles"
   },
   {
    "name": "Nethili Fish Fry",
    "price": 239,
    "veg": false,
    "category": "Deep Fry"
   },
   {
    "name": "Fish Finger",
    "price": 249,
    "veg": false,
    "category": "Deep Fry"
   },
   {
    "name": "Chicken Masala",
    "price": 269,
    "veg": false,
    "category": "Chettinad Special"
   },
   {
    "name": "Fish Fry Vanjaram",
    "price": 269,
    "veg": false,
    "category": "Deep Fry"
   },
   {
    "name": "Prawn Manchurian Dry",
    "price": 289,
    "veg": false,
    "category": "Chinese Dry And Gravy"
   },
   {
    "name": "Chicken 65 Briyani",
    "price": 299,
    "veg": false,
    "category": "Biryani"
   },
   {
    "name": "Chicken Briyani Xl",
    "price": 349,
    "veg": false,
    "category": "Biryani"
   },
   {
    "name": "Nattu Kozhi Briyani",
    "price": 358,
    "veg": false,
    "category": "Biryani"
   }
  ]
 },
 {
  "place_id": "navarkulam_priya_s_kitchen",
  "name": "Priya's Kitchen",
  "zone": "Navarkulam",
  "address": "39, 1st Floor, Mahaveer Nagar, 7th Main Road, Lawspet, Puducherry, Navarkulam, Puducherry",
  "lat": 11.961276,
  "lng": 79.820902,
  "cuisines": [
   "Sandwich",
   "Rolls",
   "North Indian"
  ],
  "cost_for_two": 300,
  "rating": 4.9,
  "source_url": "https://magicpin.in/Puducherry/Navarkulam/Restaurant/Priyas-Kitchen/store/1563c78/menu",
  "dishes": [
   {
    "name": "Veg Roll",
    "price": 75,
    "veg": true,
    "category": "Rolls"
   },
   {
    "name": "Paneer Roll",
    "price": 90,
    "veg": true,
    "category": "Rolls"
   },
   {
    "name": "Egg Roll",
    "price": 90,
    "veg": false,
    "category": "Rolls"
   },
   {
    "name": "Chicken Sausage Roll",
    "price": 110,
    "veg": false,
    "category": "Rolls"
   },
   {
    "name": "Chicken Salami Roll",
    "price": 120,
    "veg": false,
    "category": "Rolls"
   },
   {
    "name": "Paneer Tikka Capsicum Croque Monsieur [Single Layer]",
    "price": 130,
    "veg": true,
    "category": "Croque Monsieur [Single Layer]"
   },
   {
    "name": "Egg Paprika Croque Monsieur [Single Layer]",
    "price": 150,
    "veg": false,
    "category": "Croque Monsieur [Single Layer]"
   },
   {
    "name": "Chicken Sausage Olives Croque Monsieur [Single Layer]",
    "price": 170,
    "veg": false,
    "category": "Croque Monsieur [Single Layer]"
   },
   {
    "name": "Chicken Salami Olives Croque Monsieur [Single Layer]",
    "price": 190,
    "veg": false,
    "category": "Croque Monsieur [Single Layer]"
   },
   {
    "name": "Chicken Salami Olives Croque Monsieur [Double Layer]",
    "price": 230,
    "veg": false,
    "category": "Croque Monsieur [Double Layer]"
   }
  ]
 },
 {
  "place_id": "ariyankuppam_ambur_dum_briyani",
  "name": "Ambur Dum Briyani",
  "zone": "Ariyankuppam",
  "address": "No 69, Cuddalore Road, Ariyankuppam, Puducherry",
  "lat": 11.897044,
  "lng": 79.80297,
  "cuisines": [
   "North Indian"
  ],
  "cost_for_two": 500,
  "rating": 4.9,
  "source_url": "https://magicpin.in/Puducherry/Ariyankuppam/Restaurant/Ambur-Dum-Briyani/store/3037c1/menu",
  "dishes": [
   {
    "name": "Plain Biryani",
    "price": 70,
    "veg": true,
    "category": "Biryani"
   },
   {
    "name": "Kushka Biryani",
    "price": 70,
    "veg": true,
    "category": "Biryani"
   },
   {
    "name": "Egg Biryani",
    "price": 90,
    "veg": false,
    "category": "Biryani"
   },
   {
    "name": "Chicken Biryani",
    "price": 150,
    "veg": false,
    "category": "Biryani"
   }
  ]
 },
 {
  "place_id": "white_town_icon_pondy",
  "name": "ICON Pondy",
  "zone": "White Town",
  "address": "46, New 53, White Town, Puducherry, White Town, Puducherry",
  "lat": 11.925434,
  "lng": 79.831618,
  "cuisines": [
   "Chinese",
   "North Indian",
   "Fast Food",
   "Pizza"
  ],
  "cost_for_two": 400,
  "rating": 4.4,
  "source_url": "https://magicpin.in/Puducherry/White-Town/Restaurant/Icon-Pondy/store/1676088/menu",
  "dishes": [
   {
    "name": "Veg Pulao",
    "price": 230,
    "veg": true,
    "category": "Rice"
   },
   {
    "name": "Jeera Rice",
    "price": 230,
    "veg": true,
    "category": "Rice"
   },
   {
    "name": "Steam Rice",
    "price": 230,
    "veg": true,
    "category": "Rice"
   },
   {
    "name": "Veg Fried Rice",
    "price": 250,
    "veg": true,
    "category": "Rice"
   },
   {
    "name": "Schezwan Fried Rice",
    "price": 270,
    "veg": true,
    "category": "Rice"
   },
   {
    "name": "Veg Biriyani",
    "price": 280,
    "veg": true,
    "category": "Rice"
   },
   {
    "name": "Tava Pulao",
    "price": 280,
    "veg": true,
    "category": "Rice"
   },
   {
    "name": "Mushroom Freid Rice",
    "price": 290,
    "veg": true,
    "category": "Rice"
   },
   {
    "name": "Paneer Pulao",
    "price": 290,
    "veg": true,
    "category": "Rice"
   },
   {
    "name": "Paneer Fried Rice",
    "price": 300,
    "veg": true,
    "category": "Rice"
   }
  ]
 },
 {
  "place_id": "white_town_dum_safar_biryani",
  "name": "Dum Safar Biryani",
  "zone": "White Town",
  "address": "C/O Barbeque Nation - Naga Progress Avenue, No 120, Bussy St, Puducherry, 605001, White Town, Puducherry",
  "lat": 11.929521,
  "lng": 79.828459,
  "cuisines": [
   "Biryani",
   "Hyderabadi",
   "Kebab",
   "North Indian"
  ],
  "cost_for_two": 400,
  "rating": 3.4,
  "source_url": "https://magicpin.in/Puducherry/White-Town/Restaurant/Dum-Safar-Biryani/store/1533327/menu",
  "dishes": [
   {
    "name": "Whole Wheat Paratha ( 1 No)",
    "price": 55,
    "veg": true,
    "category": "Breads"
   },
   {
    "name": "Thums Up",
    "price": 67,
    "veg": true,
    "category": "Beverages"
   },
   {
    "name": "Coke Can",
    "price": 67,
    "veg": true,
    "category": "Beverages"
   },
   {
    "name": "Goli Soda",
    "price": 69,
    "veg": true,
    "category": "Beverages"
   },
   {
    "name": "Masala Chaas",
    "price": 89,
    "veg": true,
    "category": "Beverages"
   },
   {
    "name": "Coolberg Non Alcoholic Beer",
    "price": 99,
    "veg": true,
    "category": "Beverages"
   },
   {
    "name": "Sweet Lassi",
    "price": 99,
    "veg": true,
    "category": "Beverages"
   },
   {
    "name": "BBQ Pineapple Bites (6 Pcs )",
    "price": 169,
    "veg": true,
    "category": "Lite Bites"
   },
   {
    "name": "Egg Masala Dum Biryani (Serves 1-2)",
    "price": 419,
    "veg": false,
    "category": "Dum Biryani (Serves 1-2)"
   },
   {
    "name": "Chicken Dum Biryani (Boneless)",
    "price": 769
   }
  ]
 },
 {
  "place_id": "heritage_town_biggies_burger",
  "name": "Biggies Burger",
  "zone": "Heritage Town",
  "address": "52, Rangapillai Street, Heritage Town, Puducherry",
  "lat": 11.934806,
  "lng": 79.831115,
  "cuisines": [
   "Burger",
   "American",
   "Fast Food",
   "Wraps"
  ],
  "cost_for_two": 350,
  "rating": 4.5,
  "source_url": "https://magicpin.in/Puducherry/Heritage-Town/Restaurant/Biggies-Burger/store/627c20/menu",
  "dishes": [
   {
    "name": "Potato Krunch Burger",
    "price": 66,
    "veg": true,
    "category": "Veg Classic Burgers"
   },
   {
    "name": "Peri Peri Veg Burger",
    "price": 94,
    "veg": true,
    "category": "Veg Classic Burgers"
   },
   {
    "name": "Egg Twisted Burger",
    "price": 104,
    "veg": false,
    "category": "Classic Chicken Burgers"
   },
   {
    "name": "Veg Punjabi Makhani Burger",
    "price": 113,
    "veg": true,
    "category": "Veg Classic Burgers"
   },
   {
    "name": "Krunchy Peri Peri Chicken Burger",
    "price": 123,
    "veg": false,
    "category": "Classic Chicken Burgers"
   },
   {
    "name": "Krunchy Chicken Tandoori Burger",
    "price": 132,
    "veg": false,
    "category": "Classic Chicken Burgers"
   },
   {
    "name": "Peri Peri Crinkle Fries Regular",
    "price": 142,
    "veg": true,
    "category": "Fries"
   },
   {
    "name": "2 X Aloo Tikki Burger",
    "price": 161,
    "veg": true,
    "category": "Sharing Deals"
   },
   {
    "name": "Classic Veg Burgers Combo",
    "price": 170,
    "veg": true,
    "category": "Sharing Deals"
   },
   {
    "name": "Bigg Club Veg Wrap",
    "price": 177,
    "veg": true,
    "category": "Veg Wraps"
   }
  ]
 },
 {
  "place_id": "white_town_shawarmajaan",
  "name": "Shawarmajaan",
  "zone": "White Town",
  "address": "59(99)Ambalathadayar Madam Street Pondicherry 605001, White Town, Puducherry",
  "lat": 11.935117,
  "lng": 79.830867,
  "cuisines": [
   "Restaurant"
  ],
  "cost_for_two": 400,
  "rating": 3.7,
  "source_url": "https://magicpin.in/Puducherry/White-Town/Restaurant/Shawarmajaan/store/175343a/menu",
  "dishes": [
   {
    "name": "Gulab Jamun (Pack Of 2)",
    "price": 42,
    "veg": true,
    "category": "Desserts"
   },
   {
    "name": "Pizza Puff (Pack Of 2)",
    "price": 58,
    "veg": true,
    "category": "Sides"
   },
   {
    "name": "Potato Chilli Shots With Mayo Dip",
    "price": 63,
    "veg": true,
    "category": "Flash Sale ⚡"
   },
   {
    "name": "Falafel Kuboos Shawarma (8\")",
    "price": 64,
    "veg": true,
    "category": "Flash Sale ⚡"
   },
   {
    "name": "Potato Wedges (Small)",
    "price": 64,
    "veg": true,
    "category": "Sides"
   },
   {
    "name": "Falafel Rumali Shawarma",
    "price": 89,
    "veg": true,
    "category": "Flash Sale ⚡"
   },
   {
    "name": "Paneer Tikka Kuboos Shawarma (8\")",
    "price": 99,
    "veg": true,
    "category": "Flash Sale ⚡"
   },
   {
    "name": "Paneer Tikka Rumali Shawarma",
    "price": 99,
    "veg": true,
    "category": "Flash Sale ⚡"
   },
   {
    "name": "Spicy Chicken Shawarma- Rumali",
    "price": 123,
    "veg": false,
    "category": "Classic Shawarmas"
   },
   {
    "name": "Fiery Schezwan Paneer Shawarma",
    "price": 123,
    "veg": true,
    "category": "Flash Sale ⚡"
   }
  ]
 },
 {
  "place_id": "white_town_gilli_chai",
  "name": "Gilli Chai",
  "zone": "White Town",
  "address": "136, Mission Street, White Town, Puducherry",
  "lat": 11.936735,
  "lng": 79.83135,
  "cuisines": [
   "Fast Food",
   "Shakes"
  ],
  "cost_for_two": 300,
  "rating": 4,
  "source_url": "https://magicpin.in/Puducherry/White-Town/Restaurant/Gilli-Chai/store/4c2ac5/menu",
  "dishes": [
   {
    "name": "Peach Iced Chai",
    "price": 100,
    "veg": true,
    "category": "Iced Chai"
   },
   {
    "name": "Lemon Iced Chai",
    "price": 100,
    "veg": true,
    "category": "Iced Chai"
   },
   {
    "name": "Masala Iced Chai",
    "price": 100,
    "veg": true,
    "category": "Iced Chai"
   },
   {
    "name": "Gilli Milk Chai",
    "price": 120,
    "veg": true,
    "category": "Milk Chai"
   },
   {
    "name": "Mint Milk Chai",
    "price": 150,
    "veg": true,
    "category": "Milk Chai"
   },
   {
    "name": "Cardamom Milk Chai",
    "price": 150,
    "veg": true,
    "category": "Milk Chai"
   },
   {
    "name": "Dry Ginger Milk Chai",
    "price": 150,
    "veg": true,
    "category": "Milk Chai"
   },
   {
    "name": "Masala Milk Chai",
    "price": 150,
    "veg": true,
    "category": "Milk Chai"
   },
   {
    "name": "Ginger Milk Chai",
    "price": 150,
    "veg": true,
    "category": "Milk Chai"
   },
   {
    "name": "Mint Black Chai",
    "price": 150,
    "veg": true,
    "category": "Black Chai"
   }
  ]
 },
 {
  "place_id": "white_town_shree_balaji_mess",
  "name": "Shree Balaji Mess",
  "zone": "White Town",
  "address": "51/5, Mission Street, Opposite Chettiyar Temple, White Town, Puducherry",
  "lat": 11.936846,
  "lng": 79.831429,
  "cuisines": [
   "North Indian",
   "Shakes"
  ],
  "cost_for_two": 300,
  "rating": 4.5,
  "source_url": "https://magicpin.in/Puducherry/White-Town/Restaurant/Shree-Balaji-Mess/store/351bab/menu",
  "dishes": [
   {
    "name": "Jeera Rice",
    "price": 110,
    "veg": true,
    "category": "Rice"
   },
   {
    "name": "Mushroom Pulao",
    "price": 140,
    "veg": true,
    "category": "Rice"
   },
   {
    "name": "Gobi 65",
    "price": 180,
    "veg": true,
    "category": "Starters"
   }
  ]
 },
 {
  "place_id": "heritage_town_faasos_wraps_rolls_shawarma",
  "name": "Faasos - Wraps, Rolls & Shawarma",
  "zone": "Heritage Town",
  "address": "59(99), Ambalathadayar Madam Street, Heritage Town, Puducherry",
  "lat": 11.936752,
  "lng": 79.829181,
  "cuisines": [
   "Rolls",
   "Wraps",
   "North Indian",
   "Desserts"
  ],
  "cost_for_two": 400,
  "rating": 4.3,
  "source_url": "https://magicpin.in/Puducherry/Heritage-Town/Restaurant/Faasos-Wraps,-Rolls-and-Shawarma/store/3430cc/menu",
  "dishes": [
   {
    "name": "Veg Classic Wrap With Side And Beverage Meal",
    "price": 123,
    "veg": true,
    "category": "Meals For 1 (starting At 125)"
   },
   {
    "name": "Non-Veg Classic Wrap & Wedges Meal At 189",
    "price": 123,
    "veg": false,
    "category": "Meals For 1 (starting At 125)"
   },
   {
    "name": "2 Classic Veg Wraps At 99 Each",
    "price": 129,
    "veg": true,
    "category": "Super Saver Combos"
   },
   {
    "name": "Spicy Chicken Shawarma",
    "price": 142
   }
  ]
 },
 {
  "place_id": "heritage_town_sweet_truth_cake_and_desserts",
  "name": "Sweet Truth - Cake and Desserts",
  "zone": "Heritage Town",
  "address": "59(99), Ambalathadayar Madam Street, Heritage Town, Puducherry",
  "lat": 11.936786,
  "lng": 79.829204,
  "cuisines": [
   "Cake",
   "Pastry",
   "Desserts"
  ],
  "cost_for_two": 400,
  "rating": 4.6,
  "source_url": "https://magicpin.in/Puducherry/Heritage-Town/Restaurant/Sweet-Truth-Cake-And-Desserts/store/3a61c0/menu",
  "dishes": [
   {
    "name": "Rich Red Velvet Pastry",
    "price": 79,
    "veg": true,
    "category": "Flash Sale ⚡"
   },
   {
    "name": "Chocolate Truffle Pastry (Pack Of 2)",
    "price": 106,
    "veg": true,
    "category": "Flash Sale ⚡"
   },
   {
    "name": "Chocolate Truffle Pastry",
    "price": 119,
    "veg": true,
    "category": "Flash Sale ⚡"
   },
   {
    "name": "Walnut Brownie + Choco Chip Brownie (Box Of 2)",
    "price": 119,
    "veg": true,
    "category": "Flash Sale ⚡"
   },
   {
    "name": "Biscoff Cheesecake Jar",
    "price": 119,
    "veg": true,
    "category": "Flash Sale ⚡"
   },
   {
    "name": "Death By Chocolate Cake Jar (Pack Of 2)",
    "price": 207,
    "veg": true,
    "category": "Dessert Jars"
   },
   {
    "name": "Pineapple Cake (500gm) (Eggless)",
    "price": 357,
    "veg": true,
    "category": "Flash Sale ⚡"
   },
   {
    "name": "Butterscotch Cake - 500gm",
    "price": 376,
    "veg": true,
    "category": "Cream Cakes"
   },
   {
    "name": "Dutch Chocolate Truffle Cake (500 Gm) (Eggless)",
    "price": 389,
    "veg": true,
    "category": "Chocolate Cakes"
   },
   {
    "name": "Chocolate Mousse Cake (500 Gm) (Eggless)",
    "price": 389,
    "veg": true,
    "category": "Chocolate Cakes"
   }
  ]
 },
 {
  "place_id": "heritage_town_faasos_signature_wraps_rolls",
  "name": "Faasos Signature Wraps & Rolls",
  "zone": "Heritage Town",
  "address": "59 99 Ambalathadayar,Madam Street,Madam Street ,Pondicherry 605001, Heritage Town, Puducherry",
  "lat": 11.936868,
  "lng": 79.829199,
  "cuisines": [
   "Rolls",
   "Fast Food",
   "Wraps",
   "Desserts"
  ],
  "cost_for_two": 300,
  "rating": 4.1,
  "source_url": "https://magicpin.in/Puducherry/Heritage-Town/Restaurant/Faasos-Signature-Wraps-and-Rolls/store/1553298/menu",
  "dishes": [
   {
    "name": "Potato Chilli Shots With Mayo Dip",
    "price": 59,
    "veg": true,
    "category": "Flash Sale ⚡"
   },
   {
    "name": "Potato Wedges",
    "price": 64,
    "veg": true,
    "category": "Sides"
   },
   {
    "name": "Sizzled Falafel Shawarma",
    "price": 94,
    "veg": true,
    "category": "Flash Sale ⚡"
   },
   {
    "name": "Teekha Chaska Sausages",
    "price": 99,
    "veg": false,
    "category": "Flash Sale ⚡"
   },
   {
    "name": "Lebanese Falafel Veggie Wrap",
    "price": 113,
    "veg": true,
    "category": "Flash Sale ⚡"
   },
   {
    "name": "Lebanese Falafel Wholewheat Wrap",
    "price": 129,
    "veg": true,
    "category": "Flash Sale ⚡"
   },
   {
    "name": "Garlic Cheese Manchurian Wrap",
    "price": 129,
    "veg": true,
    "category": "Must Try Wraps"
   },
   {
    "name": "New York Cheesecake",
    "price": 136,
    "veg": false,
    "category": "Pastries, Jars & Cheesecake"
   },
   {
    "name": "Special Smoky Chicken Shawarma",
    "price": 155,
    "veg": false,
    "category": "Regular Shawarmas"
   },
   {
    "name": "Classic Smoky Chicken Shawarma",
    "price": 159
   }
  ]
 },
 {
  "place_id": "white_town_richy_rich",
  "name": "Richy Rich",
  "zone": "White Town",
  "address": "25, Nehru St, MG Road Area, , White Town, Puducherry",
  "lat": 11.935672,
  "lng": 79.832222,
  "cuisines": [
   "Fast Food",
   "Street Food",
   "Bakery",
   "Sandwich"
  ],
  "cost_for_two": 300,
  "rating": 4.2,
  "source_url": "https://magicpin.in/Puducherry/White-Town/Restaurant/Richy-Rich/store/311905/menu",
  "dishes": [
   {
    "name": "Veg Roll [2 Pieces]",
    "price": 50,
    "veg": true,
    "category": "Rolls"
   },
   {
    "name": "Chicken Roll [2 Pieces]",
    "price": 60,
    "veg": false,
    "category": "Rolls"
   },
   {
    "name": "Tomato Cheese Pizza [8 Inches]",
    "price": 160,
    "veg": true,
    "category": "Pizza"
   },
   {
    "name": "Corn Cheese Pizza [8 Inches]",
    "price": 170,
    "veg": true,
    "category": "Pizza"
   },
   {
    "name": "Baby Corn Pizza [8 Inches]",
    "price": 180,
    "veg": true,
    "category": "Pizza"
   },
   {
    "name": "Mushroom Pizza [8 Inches]",
    "price": 180,
    "veg": true,
    "category": "Pizza"
   },
   {
    "name": "Olive Pizza [8 Inches]",
    "price": 200,
    "veg": true,
    "category": "Pizza"
   },
   {
    "name": "Paneer, Corn And Mushroom Pizza [8 Inches]",
    "price": 230,
    "veg": true,
    "category": "Pizza"
   },
   {
    "name": "Mixed Pizza [8 Inches]",
    "price": 250,
    "veg": true,
    "category": "Pizza"
   },
   {
    "name": "Chicken Nuggets Pizza [8 Inches]",
    "price": 260,
    "veg": false,
    "category": "Pizza"
   }
  ]
 },
 {
  "place_id": "heritage_town_behrouz_biryani",
  "name": "Behrouz Biryani",
  "zone": "Heritage Town",
  "address": "59(99), Ambalathadayar Madam Street, Heritage Town, Puducherry",
  "lat": 11.936777,
  "lng": 79.829219,
  "cuisines": [
   "North Indian",
   "Mughlai",
   "Chinese",
   "Rolls"
  ],
  "cost_for_two": 600,
  "rating": 3.7,
  "source_url": "https://magicpin.in/Puducherry/Heritage-Town/Restaurant/Behrouz-Biryani/store/3a61ba/menu",
  "dishes": [
   {
    "name": "Murgh Koobideh (Chicken Tikki Kebab)",
    "price": 99,
    "veg": false,
    "category": "Flash Sale ⚡"
   },
   {
    "name": "Murgh Seekh Kebab",
    "price": 140,
    "veg": false,
    "category": "Dastaan E Kebabs"
   },
   {
    "name": "Subz-E-Biryani Thali With Kebabs",
    "price": 179,
    "veg": true,
    "category": "Flash Sale ⚡"
   },
   {
    "name": "Aftaabi Murgh Tikka Masala",
    "price": 199,
    "veg": false,
    "category": "Flash Sale ⚡"
   },
   {
    "name": "Royal Murgh Tikka Masala Thali",
    "price": 219,
    "veg": false,
    "category": "Flash Sale ⚡"
   },
   {
    "name": "Hyderabadi Lazeez Bhuna Murgh Biryani (Dum Chicken Biryani)(Spicy)",
    "price": 1072,
    "veg": false,
    "category": "Flash Sale ⚡"
   }
  ]
 },
 {
  "place_id": "heritage_town_veg_darbar_by_behrouz_biryani",
  "name": "Veg Darbar by Behrouz Biryani",
  "zone": "Heritage Town",
  "address": "59 99 Ambalathadayar,Madam Street,Madam Street ,Pondicherry 605001, Heritage Town, Puducherry",
  "lat": 11.936789,
  "lng": 79.829143,
  "cuisines": [
   "Biryani",
   "Mughlai",
   "North Indian"
  ],
  "cost_for_two": 600,
  "rating": 4.9,
  "source_url": "https://magicpin.in/Puducherry/Heritage-Town/Restaurant/Veg-Darbar-By-Behrouz-Biryani/store/15345b1/menu",
  "dishes": [
   {
    "name": "Mughlai Gravy",
    "price": 32,
    "veg": true,
    "category": "Sides"
   },
   {
    "name": "Moong Dal Halwa (80 Gm)",
    "price": 71,
    "veg": true,
    "category": "Desserts"
   },
   {
    "name": "Hara Bhara Kebab",
    "price": 103,
    "veg": true,
    "category": "Dastan-e-Kebab (Starters)"
   },
   {
    "name": "Royal Dal Makhani Thali",
    "price": 194,
    "veg": true,
    "category": "Royal Curry & Thali"
   },
   {
    "name": "Royal Paneer Curry Combo (Serves 1)",
    "price": 227,
    "veg": true,
    "category": "Veg Specials"
   },
   {
    "name": "Shahi Veg Biryani & Kebab Combo (Serves 1)",
    "price": 256,
    "veg": true,
    "category": "Veg Specials"
   },
   {
    "name": "Rivayati Paneer Curry Combo (Serves 2)",
    "price": 393,
    "veg": true,
    "category": "Royal Curries & Breads"
   },
   {
    "name": "Royal Paneer Daawat Combo (Serves 2)",
    "price": 441,
    "veg": true,
    "category": "Veg Specials"
   },
   {
    "name": "Lucknowi Subz-e-Biryani (Veg Dum Biryani)(Mild Spicy)",
    "price": 861,
    "veg": true,
    "category": "Lucknowi Biryani (Signature Recipe - Mild Spicy)"
   }
  ]
 },
 {
  "place_id": "mudaliarpet_sundae_everyday_ice_cream",
  "name": "Sundae Everyday Ice Cream",
  "zone": "Mudaliarpet",
  "address": "No.9, Sri Aurobindo Street, Heritage Town , ARIYAN KUPPAM, Mudaliarpet, Puducherry",
  "lat": 11.937822,
  "lng": 79.832816,
  "cuisines": [
   "Ice Cream",
   "Desserts"
  ],
  "cost_for_two": 300,
  "rating": 4.9,
  "source_url": "https://magicpin.in/Puducherry/Mudaliarpet/Restaurant/Sundae-Everyday-Ice-Cream/store/627b13/menu",
  "dishes": [
   {
    "name": "Vanilla Ice Cream Scoop",
    "price": 60,
    "veg": true,
    "category": "Menu"
   },
   {
    "name": "Chocolate Ice Cream Scoop",
    "price": 70,
    "veg": true,
    "category": "Menu"
   },
   {
    "name": "Belgian Chocolate Sundae",
    "price": 160,
    "veg": true,
    "category": "Menu"
   },
   {
    "name": "Nutty Caramel Sundae",
    "price": 170,
    "veg": true,
    "category": "Menu"
   },
   {
    "name": "Hot Chocolate Fudge",
    "price": 180,
    "veg": true,
    "category": "Menu"
   },
   {
    "name": "Death By Chocolate Sundae",
    "price": 190,
    "veg": true,
    "category": "Menu"
   }
  ]
 },
 {
  "place_id": "white_town_veg_meals_by_lunchbox",
  "name": "Veg Meals by Lunchbox",
  "zone": "White Town",
  "address": "Plot No : 59/99, 1St Floor, Ambalathadayar Madam Street, Near Dhena Bank, White Town, Puducherry",
  "lat": 11.93687,
  "lng": 79.8292,
  "cuisines": [
   "North Indian",
   "Biryani",
   "Mughlai"
  ],
  "cost_for_two": 400,
  "rating": 4.9,
  "source_url": "https://magicpin.in/Puducherry/White-Town/Restaurant/Veg-Meals-By-Lunchbox/store/61a981/menu",
  "dishes": [
   {
    "name": "Gulab Jamun",
    "price": 25,
    "veg": true,
    "category": "Desserts"
   },
   {
    "name": "Potato Chilli Shots With Mayo Dip",
    "price": 59,
    "veg": true,
    "category": "Flash Sale ⚡"
   },
   {
    "name": "Moong Dal Halwa",
    "price": 71,
    "veg": true,
    "category": "Desserts"
   },
   {
    "name": "Potato Wedges (Medium)",
    "price": 84,
    "veg": true,
    "category": "Starters And Beverages"
   },
   {
    "name": "Pindi Chole Bowl",
    "price": 123,
    "veg": true,
    "category": "Flash Sale ⚡"
   },
   {
    "name": "Rajma & Paratha Lunchbox",
    "price": 137,
    "veg": true,
    "category": "Paratha Lunchbox"
   },
   {
    "name": "Rajma & Chapati Lunchbox",
    "price": 139,
    "veg": true,
    "category": "Flash Sale ⚡"
   },
   {
    "name": "Dal Makhani & Chapati Lunchbox",
    "price": 139,
    "veg": true,
    "category": "Flash Sale ⚡"
   },
   {
    "name": "Rajma Chawal Lunchbox",
    "price": 139,
    "veg": true,
    "category": "Flash Sale ⚡"
   },
   {
    "name": "Pindi Chole With Kulcha Lunchbox",
    "price": 149,
    "veg": true,
    "category": "Flash Sale ⚡"
   }
  ]
 },
 {
  "place_id": "navarkulam_lunchbox_meals_thalis",
  "name": "Lunchbox - Meals & Thalis",
  "zone": "Navarkulam",
  "address": "59(99), Ambalathadayar Madam Street, Navarkulam, Puducherry",
  "lat": 11.936868,
  "lng": 79.829199,
  "cuisines": [
   "Meal delivery",
   "Lunch restaurant"
  ],
  "cost_for_two": 300,
  "rating": 4.4,
  "source_url": "https://magicpin.in/Puducherry/Navarkulam/Restaurant/Lunchbox-Meals-and-Thalis/store/5ac76b/menu",
  "dishes": [
   {
    "name": "Moong Dal Halwa",
    "price": 71,
    "veg": true,
    "category": "Desserts"
   },
   {
    "name": "Chapati Tub (6 Pcs)",
    "price": 72,
    "veg": true,
    "category": "Breads & Rice"
   },
   {
    "name": "Aloo Paratha & Curd Meal (2 Pcs)",
    "price": 130
   },
   {
    "name": "Pindi Chole With Chapati Lunchbox",
    "price": 143,
    "veg": true,
    "category": "Chapati Lunchbox"
   },
   {
    "name": "Mughlai Egg Curry & Rice Lunchbox",
    "price": 150,
    "veg": false,
    "category": "Rice Lunchbox"
   },
   {
    "name": "Pindi Chole Jumbo Lunchbox",
    "price": 189,
    "veg": true,
    "category": "Executive Lunchbox"
   }
  ]
 },
 {
  "place_id": "heritage_town_thalaiva_biryani",
  "name": "Thalaiva Biryani",
  "zone": "Heritage Town",
  "address": "59 99 Ambalathadayar,Madam Street,Madam Street ,Pondicherry 605001, Heritage Town, Puducherry",
  "lat": 11.936868,
  "lng": 79.829199,
  "cuisines": [
   "Biryani",
   "North Indian"
  ],
  "cost_for_two": 500,
  "rating": 3.7,
  "source_url": "https://magicpin.in/Puducherry/Heritage-Town/Restaurant/Thalaiva-Biryani/store/175cc50/menu",
  "dishes": [
   {
    "name": "Chapati (6 Pc)",
    "price": 45,
    "veg": true,
    "category": "Breads & Curries"
   },
   {
    "name": "Wheat Paratha (3 Pc)",
    "price": 45,
    "veg": true,
    "category": "Breads & Curries"
   },
   {
    "name": "Superstar Chicken Tikki Kebab",
    "price": 97,
    "veg": false,
    "category": "Starter"
   },
   {
    "name": "Spicy Chicken Kuboos Shawarma - Special (8 Inch)",
    "price": 123,
    "veg": false,
    "category": "Shawarmas"
   },
   {
    "name": "Spice Rasigan Pepper Chicken Biryani Bowl",
    "price": 129
   },
   {
    "name": "Thaar Maar Ghee Roast Chicken Biryani Bowl",
    "price": 129,
    "veg": false,
    "category": "Flash Sale ⚡"
   },
   {
    "name": "Fire Veeran Andhra Chicken Biryani Bowl",
    "price": 129,
    "veg": false,
    "category": "Flash Sale ⚡"
   },
   {
    "name": "Spicy Chicken Rumali Shawarma - Special",
    "price": 129,
    "veg": false,
    "category": "Shawarmas"
   },
   {
    "name": "Style Mannan Paneer Biryani (Serves 1 - 530gms)",
    "price": 155,
    "veg": true,
    "category": "Flash Sale ⚡"
   }
  ]
 },
 {
  "place_id": "heritage_town_the_good_bowl",
  "name": "The Good Bowl",
  "zone": "Heritage Town",
  "address": "59(99), Ambalathadayar Madam Street, Heritage Town, Puducherry",
  "lat": 11.93672,
  "lng": 79.829279,
  "cuisines": [
   "North Indian",
   "Fast Food",
   "Pasta",
   "Italian"
  ],
  "cost_for_two": 400,
  "rating": 4.8,
  "source_url": "https://magicpin.in/Puducherry/Heritage-Town/Restaurant/The-Good-Bowl/store/3a6483/menu",
  "dishes": [
   {
    "name": "Potato Wedges (Medium)",
    "price": 59,
    "veg": true,
    "category": "Flash Sale ⚡"
   },
   {
    "name": "Egg Biryani Bowl",
    "price": 120,
    "veg": false,
    "category": "Flash Sale ⚡"
   },
   {
    "name": "Pindi Chole - Lite Rice Bowl",
    "price": 124,
    "veg": true,
    "category": "SAVE-ry Bowls Under 200"
   },
   {
    "name": "Roast Vegetables Lite Rice Bowl",
    "price": 129
   },
   {
    "name": "Mexican Baked Cheese Rice Bowl",
    "price": 135,
    "veg": true,
    "category": "Flash Sale ⚡"
   },
   {
    "name": "Veg Biryani Bowl",
    "price": 139,
    "veg": true,
    "category": "Flash Sale ⚡"
   },
   {
    "name": "Pindi Chole Rice Bowl",
    "price": 139,
    "veg": true,
    "category": "Flash Sale ⚡"
   },
   {
    "name": "Classic Rajma Rice Bowl",
    "price": 139,
    "veg": true,
    "category": "Flash Sale ⚡"
   },
   {
    "name": "Dal Makhani Rice Bowl",
    "price": 139,
    "veg": true,
    "category": "Flash Sale ⚡"
   },
   {
    "name": "Paneer Biryani Bowl",
    "price": 149,
    "veg": true,
    "category": "Flash Sale ⚡"
   }
  ]
 },
 {
  "place_id": "heritage_town_the_biryani_life",
  "name": "The Biryani Life",
  "zone": "Heritage Town",
  "address": "59(99), Ambalathadayar Madam Street, Heritage Town, Puducherry",
  "lat": 11.936726,
  "lng": 79.829223,
  "cuisines": [
   "Biryani",
   "North Indian",
   "Mughlai",
   "Desserts"
  ],
  "cost_for_two": 400,
  "rating": 4.3,
  "source_url": "https://magicpin.in/Puducherry/Heritage-Town/Restaurant/The-Biryani-Life/store/5b6372/menu",
  "dishes": [
   {
    "name": "Spiced North Indian Gravy",
    "price": 23,
    "veg": true,
    "category": "Starters & Kebabs"
   },
   {
    "name": "Mint Raita (80 Gm)",
    "price": 25,
    "veg": true,
    "category": "Starters & Kebabs"
   },
   {
    "name": "Nafees Laccha Paratha (Pack Of 2)",
    "price": 59,
    "veg": true,
    "category": "Breads"
   },
   {
    "name": "Falafel Rumali Shawarma",
    "price": 71,
    "veg": true,
    "category": "Flash Sale ⚡"
   },
   {
    "name": "Chapati Tub (6 Pcs)",
    "price": 72,
    "veg": true,
    "category": "Breads"
   },
   {
    "name": "Paneer Tikka Kuboos Shawarma (8 Inch)",
    "price": 74,
    "veg": true,
    "category": "Flash Sale ⚡"
   },
   {
    "name": "Spicy Chicken Kuboos Shawarma - Classic (8 Inch)",
    "price": 80,
    "veg": false,
    "category": "Flash Sale ⚡"
   },
   {
    "name": "Hyderabadi Biryani Rice",
    "price": 85,
    "veg": true,
    "category": "Flash Sale ⚡"
   },
   {
    "name": "Lucknowi Mini Veg Biryani",
    "price": 115,
    "veg": true,
    "category": "Flash Sale ⚡"
   },
   {
    "name": "Lucknowi Mini Chicken Biryani",
    "price": 119,
    "veg": false,
    "category": "Flash Sale ⚡"
   }
  ]
 },
 {
  "place_id": "anna_nagar_domino_s_pizza",
  "name": "Domino's Pizza",
  "zone": "Anna Nagar",
  "address": "75, 100 Feet Road, GKM Arcade, Anna Nagar, MG Road, Puducherry, Anna Nagar, Puducherry",
  "lat": 11.931714,
  "lng": 79.808381,
  "cuisines": [
   "Pizza",
   "Italian",
   "Fast Food",
   "Desserts"
  ],
  "cost_for_two": 400,
  "rating": 4.3,
  "source_url": "https://magicpin.in/Puducherry/Anna-Nagar/Restaurant/Dominos-Pizza/store/303714/menu",
  "dishes": [
   {
    "name": "Cheesy Dip",
    "price": 26,
    "veg": true,
    "category": "Sides"
   },
   {
    "name": "Veg Parcel",
    "price": 44,
    "veg": true,
    "category": "Sides"
   },
   {
    "name": "Chicken Parcel",
    "price": 53,
    "veg": false,
    "category": "Sides"
   },
   {
    "name": "Taco Mexicana Veg (Single)",
    "price": 75,
    "veg": true,
    "category": "Sides"
   },
   {
    "name": "Choco Lava Cake",
    "price": 101,
    "veg": true,
    "category": "Choco Lava & Desserts"
   },
   {
    "name": "Burger Pizza - Classic Veg",
    "price": 106,
    "veg": true,
    "category": "Sides"
   },
   {
    "name": "Margherita Pizza",
    "price": 114,
    "veg": true,
    "category": "Bestsellers"
   },
   {
    "name": "Garlic Breadsticks",
    "price": 114,
    "veg": true,
    "category": "Sides"
   },
   {
    "name": "Pepper Barbecue Chicken",
    "price": 114,
    "veg": false,
    "category": "Pizza Mania"
   },
   {
    "name": "Garlic Breadsticks + Cheesy Dip",
    "price": 132,
    "veg": true,
    "category": "Value Combos"
   }
  ]
 },
 {
  "place_id": "thanthai_periyar_na_oyalo_pizza",
  "name": "Oyalo Pizza",
  "zone": "Thanthai Periyar Na",
  "address": "New  Plot No: 86 (Old Plot No: 89), 1st Cross Street, Sithananda Nagar, Ellaopillaichavady, Villianur Main Road, Puthupalayam Village, Puducherry Municipality, Puducherry-605005 , Thanthai Periyar Na, Puducherry",
  "lat": 11.931806,
  "lng": 79.806111,
  "cuisines": [
   "Pizza",
   "Pasta",
   "Sandwich",
   "Desserts"
  ],
  "cost_for_two": 400,
  "rating": 4.9,
  "source_url": "https://magicpin.in/Puducherry/Thanthai-Periyar-Na/Restaurant/Oyalo-Pizza/store/3576c1/menu",
  "dishes": [
   {
    "name": "Brownie",
    "price": 89,
    "veg": true,
    "category": "Pastries"
   },
   {
    "name": "Brownie With Ice Cream",
    "price": 119,
    "veg": true,
    "category": "Pizza — Popular Items"
   },
   {
    "name": "Peri Peri Crispy French Fries",
    "price": 125,
    "veg": true,
    "category": "Pizza — Popular Items"
   },
   {
    "name": "Crispy French Fries",
    "price": 129,
    "veg": true,
    "category": "STARTERS"
   },
   {
    "name": "White Forest Wonder Pastry",
    "price": 135,
    "veg": true,
    "category": "Pizza — Popular Items"
   },
   {
    "name": "Black Forest Delight Pastry",
    "price": 149,
    "veg": true,
    "category": "Pastries"
   },
   {
    "name": "Blueberry Burst Pastry",
    "price": 149,
    "veg": true,
    "category": "Pastries"
   },
   {
    "name": "Cheesecake Slice",
    "price": 169,
    "veg": true,
    "category": "Pizza — Popular Items"
   },
   {
    "name": "Rainbow",
    "price": 169,
    "veg": true,
    "category": "Pastries"
   },
   {
    "name": "Paneer Pops",
    "price": 199,
    "veg": true,
    "category": "Pizza — Popular Items"
   }
  ]
 },
 {
  "place_id": "anna_nagar_house_of_candy",
  "name": "House Of Candy",
  "zone": "Anna Nagar",
  "address": "7, 3rd Floor, Providence Mall, Venkata, Subha Reddiar Salai, MG Road, Anna Nagar, Puducherry",
  "lat": 11.928879,
  "lng": 79.820287,
  "cuisines": [
   "Desserts",
   "Light Bites"
  ],
  "cost_for_two": 300,
  "rating": 4.9,
  "source_url": "https://magicpin.in/Puducherry/Anna-Nagar/Restaurant/House-Of-Candy/store/586c46/menu",
  "dishes": [
   {
    "name": "Choco Vanilla Fudge Candy [100 Grams]",
    "price": 212,
    "veg": true,
    "category": "Candies"
   },
   {
    "name": "Fizzy Cola Bottle Candy [100 G]",
    "price": 223,
    "veg": true,
    "category": "Candies"
   },
   {
    "name": "Fruit Jellies Candy [100 G]",
    "price": 223,
    "veg": true,
    "category": "Candies"
   },
   {
    "name": "Giant Apple Cable Candy [100 G]",
    "price": 223,
    "veg": false,
    "category": "Candies"
   },
   {
    "name": "Jelly Mix Candy [100 G]",
    "price": 223,
    "veg": false,
    "category": "Candies"
   },
   {
    "name": "Funny Faces [100 G]",
    "price": 223,
    "veg": true,
    "category": "Candies"
   }
  ]
 },
 {
  "place_id": "kuyavarpalayam_chennai_qurbhani_biryani_hotel",
  "name": "Chennai Qurbhani Biryani Hotel",
  "zone": "Kuyavarpalayam",
  "address": "52, Iyyanar Koil Street, Kosapalayam, Kuyavarpalayam, Puducherry",
  "lat": 11.935934,
  "lng": 79.813262,
  "cuisines": [
   "Biryani",
   "Chinese",
   "South Indian"
  ],
  "cost_for_two": 200,
  "rating": 4.9,
  "source_url": "https://magicpin.in/Puducherry/Kuyavarpalayam/Restaurant/Chennai-Qurbhani-Biryani-Hotel/store/34c5c9/menu",
  "dishes": [
   {
    "name": "2 Parotta With Non Veg Gravy",
    "price": 50,
    "veg": false,
    "category": "Meals"
   },
   {
    "name": "2 Parotta With Veg Gravy",
    "price": 50,
    "veg": true,
    "category": "Meals"
   },
   {
    "name": "Chicken Leg Piece [1 Piece]",
    "price": 70,
    "veg": false,
    "category": "Starters"
   },
   {
    "name": "Chicken Lollipop [4 Pieces]",
    "price": 120,
    "veg": false,
    "category": "Starters"
   },
   {
    "name": "Chicken 65",
    "price": 120,
    "veg": false,
    "category": "Starters"
   },
   {
    "name": "Grilled Chicken",
    "price": 150,
    "veg": false,
    "category": "Starters"
   },
   {
    "name": "Boneless Chicken 65",
    "price": 150,
    "veg": false,
    "category": "Starters"
   },
   {
    "name": "Chicken Fry",
    "price": 150,
    "veg": false,
    "category": "Starters"
   },
   {
    "name": "Chilli Chicken Dry",
    "price": 160,
    "veg": false,
    "category": "Starters"
   },
   {
    "name": "Fish 65",
    "price": 200,
    "veg": false,
    "category": "Starters"
   }
  ]
 }
]
