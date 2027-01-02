# 我说的话 / 客户说的话，各带译文
MINE=[("你好，我是做箱包的工厂，很高兴认识你。","Hello, we are a luggage factory. Nice to meet you."),
("请问你需要多少个行李箱？","How many suitcases do you need?"),
("这一款一共有三个颜色，黑色、蓝色和红色。","This model comes in three colors, black, blue and red."),
("价格是二十六美元一个。","The price is twenty six dollars each."),
("好的，我明天把报价单发给你。","Okay, I will send you the quotation tomorrow."),
("你好。","Hello."),
("没问题，可以做。","No problem, we can do it."),
("如果你要的数量超过五百个，我可以给你便宜一点，但是要先付百分之三十的定金。","If you order more than five hundred pieces, I can give you a discount, but you need to pay a thirty percent deposit first.")]
CUST=[("Hello, is this the luggage factory?","你好，是箱包工厂吗？"),
("I want to buy two hundred suitcases.","我想买两百个行李箱。"),
("How long is the delivery time?","交货期要多久？"),
("That is too expensive for me.","这个对我来说太贵了。"),
("Okay, please send me the pictures.","好的，请把图片发给我。")]
AR={z:"مرحبا، نحن مصنع حقائب"+str(i) for i,(z,_) in enumerate(MINE)}
