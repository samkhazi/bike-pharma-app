// Bike Surgeon Inventory (parts, Moto Lab items, vendors, stock in, transfers, rack checks). Started by boot.js with the signed-in user and the data from the server.
// Every change goes to the API (server/routes.js) and the fresh data comes back.
window.startInv=function(BOOT){
const LOGO_PATH="M392.8 91.6C392.1 91.4 392.0 90.9 392.0 86.3L392.0 82.0L392.4 81.6L392.8 81.2L403.0 81.2C415.2 81.1 416.3 81.1 417.4 80.4C419.0 79.4 419.6 77.7 419.6 74.1C419.6 72.0 419.6 72.0 419.1 71.5L418.7 71.1L410.0 71.0C402.5 70.9 401.1 70.8 400.3 70.6C399.8 70.5 398.9 70.2 398.3 70.1C397.6 69.9 396.9 69.7 396.5 69.5C396.2 69.3 395.7 69.2 395.3 69.1C394.1 68.8 391.0 66.9 389.2 65.3C388.0 64.2 387.4 63.2 386.1 60.8C385.5 59.7 384.8 58.3 384.5 57.8C384.2 57.1 384.0 56.6 384.0 56.1C384.0 55.6 383.8 54.9 383.6 54.3C383.2 53.3 383.1 53.0 383.0 49.7C382.8 44.4 383.0 39.6 383.5 38.6C383.7 38.1 383.9 37.3 384.0 36.8C384.1 36.2 384.4 35.4 384.6 35.0C384.8 34.5 385.0 34.1 385.0 34.0C385.0 33.6 386.1 31.4 386.8 30.4C388.7 28.0 391.2 25.8 393.8 24.7C394.6 24.3 395.4 24.0 395.4 24.0C395.5 24.0 396.0 23.8 396.5 23.6C397.0 23.3 397.9 23.1 398.5 23.0C399.1 22.9 399.9 22.7 400.4 22.6C402.4 22.0 404.4 22.0 418.4 22.0L432.2 22.1L432.5 22.5L432.9 22.8L433.0 50.3L433.0 77.7L432.5 79.2C432.2 80.0 432.0 80.9 432.0 81.2C432.0 82.1 430.7 84.4 429.5 85.8C428.1 87.4 426.7 88.4 424.7 89.4C423.8 89.8 422.8 90.4 422.5 90.5C421.7 90.9 419.8 91.3 417.2 91.5C414.9 91.7 393.3 91.8 392.8 91.6ZM517.8 71.4C517.0 71.3 515.4 71.1 514.3 71.0C512.9 70.9 512.2 70.8 511.7 70.5C511.3 70.3 510.7 70.1 510.2 70.0C507.1 69.3 501.6 65.4 500.0 62.7C499.5 61.9 499.0 61.1 498.9 60.8C498.8 60.6 498.7 60.2 498.5 60.0C498.0 59.3 497.0 57.3 497.0 57.0C497.0 56.9 496.8 56.3 496.5 55.7C495.8 54.1 495.8 52.8 496.4 52.3C496.9 52.0 497.1 52.0 501.4 52.0C506.9 52.0 506.7 51.9 508.2 54.6C508.8 55.8 510.9 57.9 512.5 58.9C514.8 60.5 519.6 62.0 521.7 61.8C523.3 61.6 526.2 60.9 527.7 60.3C531.7 58.6 535.9 54.0 534.3 53.2C534.0 53.0 532.0 53.0 527.2 53.0C519.2 53.0 519.8 53.1 518.6 51.1C517.2 48.6 516.3 46.8 516.3 46.1C516.3 45.5 516.9 44.2 518.1 42.5C518.4 42.0 518.8 41.3 519.0 40.9C519.6 39.8 519.7 39.8 527.0 39.9C534.4 39.9 534.5 39.9 534.5 38.6C534.5 37.8 533.1 36.0 531.4 34.7C530.7 34.1 529.7 33.2 529.2 32.7C528.0 31.7 527.2 31.2 525.9 31.0C525.4 30.9 524.5 30.7 523.9 30.5C522.4 30.0 519.8 30.0 518.1 30.6C517.4 30.8 516.7 31.0 516.6 31.0C515.1 31.0 509.8 35.2 508.5 37.4C507.7 38.9 506.5 40.3 506.1 40.5C505.8 40.6 504.2 40.7 501.2 40.7L496.8 40.7L496.4 40.3C495.9 39.7 495.9 38.7 496.4 37.5C496.7 37.0 497.0 36.2 497.1 35.8C497.7 33.6 499.5 30.5 501.4 28.4C503.5 26.0 509.7 22.5 512.8 22.1C513.2 22.0 514.1 21.8 514.7 21.7C517.7 20.8 524.1 20.8 528.0 21.7C528.8 21.8 529.8 22.0 530.2 22.1C533.5 22.9 538.0 25.3 540.3 27.5C543.0 30.2 543.9 31.5 545.0 34.6C545.2 35.0 545.4 35.7 545.6 36.1C545.9 36.5 546.0 37.0 546.0 37.6C546.0 38.1 546.2 38.8 546.5 39.5L547.0 40.7L547.1 46.7L547.1 52.6L546.6 53.8C546.3 54.4 546.0 55.3 545.9 55.8C545.8 56.6 545.5 57.4 543.5 60.9C542.5 62.8 542.1 63.3 541.0 64.4C539.3 66.0 537.2 67.6 536.4 67.9C536.0 68.0 535.3 68.3 534.9 68.6C534.4 68.8 534.0 69.0 533.9 69.0C533.8 69.0 533.3 69.2 533.0 69.3C531.7 70.0 528.4 71.0 527.5 71.0C527.0 71.0 525.7 71.1 524.8 71.3C522.6 71.7 520.2 71.7 517.8 71.4ZM2.8 70.7C2.5 70.6 2.3 70.3 2.2 69.9C2.0 69.1 1.9 5.8 2.2 4.7C2.2 4.3 2.5 3.8 2.7 3.5L3.2 3.1L25.5 3.1L47.8 3.1L48.9 3.5C51.7 4.4 55.7 6.6 57.2 8.1C58.5 9.4 60.2 11.8 61.1 13.8C61.8 15.3 61.9 15.5 62.1 17.7C62.6 24.2 62.2 26.3 59.6 30.4C59.1 31.2 58.5 32.2 58.2 32.7C57.5 33.9 56.7 34.7 55.1 35.7C53.8 36.5 53.8 36.6 53.8 37.2C53.8 37.7 53.9 37.8 55.2 38.9C58.6 41.4 60.4 43.5 60.9 45.5C61.1 46.0 61.3 46.8 61.6 47.4C62.5 49.8 62.4 57.6 61.4 59.7C61.2 60.2 61.0 60.8 61.0 61.1C61.0 61.7 60.2 63.2 59.2 64.7C58.2 66.3 55.5 68.3 53.6 69.0C53.1 69.2 52.5 69.4 52.2 69.6C51.8 69.8 51.0 69.9 50.3 70.0C49.6 70.1 48.5 70.3 47.9 70.5L46.8 70.9L25.0 71.0C6.0 71.0 3.2 71.0 2.8 70.7ZM73.9 70.8C73.0 70.5 73.0 71.7 73.0 46.6C73.0 30.2 73.1 23.4 73.2 23.0C73.5 22.0 73.8 22.0 79.7 21.9C86.1 21.8 86.1 21.8 86.5 23.5C86.7 24.4 86.7 69.9 86.5 70.3C86.4 70.5 86.1 70.7 85.8 70.8C85.2 71.0 74.4 71.1 73.9 70.8ZM101.2 70.8C100.2 70.4 100.3 73.0 100.3 36.9C100.3 16.8 100.4 3.8 100.5 3.7C100.8 3.1 101.6 3.0 107.1 3.0C113.0 3.0 113.2 3.0 113.6 3.9C113.8 4.2 113.9 7.8 113.9 21.9C113.9 40.4 113.9 40.2 114.7 40.2C114.8 40.2 115.5 39.6 116.3 38.7C117.0 37.9 118.2 36.7 118.9 36.0C119.6 35.3 120.8 33.9 121.6 32.9C123.5 30.6 131.4 22.4 132.2 22.1C133.1 21.7 145.3 21.8 145.5 22.2C145.8 22.7 145.5 23.0 141.0 27.5C138.5 30.0 136.2 32.4 135.9 32.8C135.7 33.1 134.2 34.8 132.5 36.4C129.1 39.8 128.8 40.1 129.3 40.7C129.6 41.0 129.8 41.1 131.3 41.1C136.5 41.2 141.4 43.7 142.0 46.5C142.1 47.0 142.3 47.7 142.5 48.0C142.7 48.4 142.9 49.3 143.0 49.9C143.1 50.6 143.3 51.5 143.5 51.9L143.9 52.8L144.0 61.5L144.0 70.2L143.6 70.6L143.2 71.0L137.5 71.0L131.8 71.0L131.4 70.6L131.0 70.2L131.0 64.4C131.0 58.3 130.9 57.4 130.2 55.3C129.2 52.1 127.9 51.7 119.4 51.7L114.8 51.7L114.3 52.1L113.9 52.6L113.9 61.3L113.9 70.0L113.5 70.5L113.0 70.9L107.3 71.0C104.2 71.0 101.4 70.9 101.2 70.8ZM173.3 70.8C172.9 70.8 172.1 70.5 171.4 70.4C170.8 70.2 169.9 70.0 169.5 70.0C168.9 70.0 168.2 69.8 167.3 69.4C166.5 69.1 165.5 68.6 165.0 68.4C164.5 68.2 163.9 68.0 163.7 67.9C163.0 67.7 161.5 66.8 160.5 66.0C160.0 65.6 159.3 65.0 158.9 64.8C158.2 64.3 156.8 62.4 156.0 60.9C155.9 60.6 155.3 59.5 154.9 58.6C154.4 57.7 154.0 56.8 154.0 56.6C154.0 56.4 153.8 55.8 153.6 55.3C153.2 54.6 153.1 54.0 153.0 52.5C152.9 51.4 152.7 49.9 152.6 49.0C152.3 46.9 152.3 45.6 152.7 43.1C152.8 41.9 153.0 40.5 153.0 39.9C153.0 39.2 153.1 38.7 153.5 37.9C153.8 37.4 154.0 36.7 154.0 36.5C154.0 36.3 154.2 35.7 154.4 35.2C154.6 34.8 154.9 34.0 155.1 33.6C156.1 30.1 160.9 25.4 165.0 23.9C170.1 22.0 169.9 22.0 183.8 22.0L195.2 22.1L195.5 22.5C195.9 22.8 195.9 23.0 196.0 26.5C196.0 30.5 196.0 30.7 195.4 31.3L195.0 31.7L185.3 31.7C172.5 31.7 172.9 31.6 170.2 34.1C168.6 35.6 168.2 36.2 167.9 38.0C167.5 39.7 167.6 40.4 168.2 40.8C168.3 40.9 174.4 41.0 181.7 41.0L195.0 41.1L195.5 41.5L195.9 42.0L195.9 46.4C195.9 50.6 195.9 50.7 195.6 51.0C195.0 51.4 191.3 51.5 178.9 51.5L168.3 51.4L167.8 51.9C167.1 52.6 167.1 53.1 167.6 54.4C167.8 55.1 168.0 55.8 168.1 56.1C168.1 56.3 168.7 57.0 169.3 57.7C170.6 59.1 171.9 59.8 173.7 60.0C174.4 60.1 175.4 60.2 176.0 60.3C176.6 60.4 181.1 60.5 186.1 60.6L195.1 60.7L195.5 61.2L196.0 61.6L196.0 65.7C196.0 70.1 195.9 70.5 195.2 70.8C194.8 71.0 174.6 71.0 173.3 70.8ZM208.4 70.6C207.8 70.1 207.7 69.0 207.7 64.4C207.7 60.2 207.8 59.6 208.7 59.2C209.0 59.1 213.1 59.0 226.4 59.0C235.9 59.0 244.0 58.9 244.3 58.9C248.4 57.9 250.3 56.7 251.5 54.6C251.9 53.8 251.9 53.6 251.9 51.4C251.9 49.2 251.9 49.0 251.4 47.5C250.4 44.9 248.6 43.4 245.9 42.9C245.2 42.8 244.1 42.6 243.4 42.4C242.4 42.2 240.8 42.1 231.4 42.0L220.6 41.9L219.3 41.4C218.6 41.2 217.7 41.0 217.5 41.0C217.2 41.0 216.5 40.8 216.1 40.6C215.6 40.4 214.8 40.1 214.3 39.9C213.1 39.6 210.7 38.0 209.1 36.4C207.7 35.1 206.6 33.2 206.0 31.4C205.9 31.1 205.6 30.4 205.4 29.9C205.2 29.5 205.0 28.8 205.0 28.6C205.0 28.3 204.8 27.6 204.7 27.0C204.1 25.2 204.0 22.8 204.6 20.6C204.8 19.7 205.0 18.4 205.0 17.8C205.0 17.0 205.1 16.5 205.4 15.9C205.6 15.4 205.9 14.7 206.0 14.4C206.2 13.7 208.3 10.4 209.3 9.3C211.2 7.1 213.0 5.9 215.8 4.9C216.4 4.7 217.5 4.3 218.2 3.9C220.1 3.0 220.6 3.0 243.7 3.0L263.2 3.0L263.6 3.4L264.0 3.8L264.0 8.9C263.9 13.9 263.9 14.0 263.6 14.4L263.2 14.7L245.4 14.7C226.0 14.8 224.7 14.8 223.4 15.6C222.2 16.3 221.2 17.4 221.0 18.1C220.9 18.5 220.6 19.2 220.4 19.7C220.0 20.5 220.0 20.8 220.0 22.7C220.0 24.7 220.0 24.8 220.6 26.0C221.4 27.5 222.1 28.3 223.7 29.2L224.9 29.9L227.2 30.0C228.5 30.1 233.9 30.2 239.2 30.2C247.1 30.3 249.0 30.4 250.0 30.6C250.7 30.7 252.1 30.9 253.2 31.0C256.1 31.3 256.8 31.7 262.5 36.3C264.0 37.5 266.0 40.1 266.0 40.8C266.0 41.0 266.2 41.5 266.4 42.0C266.7 42.5 267.0 43.5 267.1 44.2C267.2 44.9 267.5 45.8 267.6 46.3C268.1 47.9 268.0 54.0 267.5 55.1C267.3 55.5 267.1 56.4 267.0 56.9C266.9 57.5 266.7 58.3 266.4 58.8C266.2 59.3 266.0 59.7 266.0 59.8C266.0 60.9 263.3 65.2 261.8 66.6C260.2 68.0 256.3 69.8 254.6 70.0C253.8 70.1 252.7 70.3 252.0 70.5L250.8 70.9L229.8 71.0L208.9 71.0L208.4 70.6ZM292.6 70.8C292.0 70.8 291.1 70.6 290.5 70.4C290.0 70.2 289.2 70.0 288.8 70.0C288.1 70.0 287.4 69.7 284.5 68.3C281.9 67.0 279.0 63.3 279.0 61.2C279.0 60.9 278.8 60.1 278.5 59.6L278.1 58.6L278.0 40.6L278.0 22.7L278.4 22.3C278.9 22.0 279.1 22.0 284.3 22.0C290.1 22.0 290.5 22.0 290.8 22.8C290.9 23.1 291.0 27.8 291.0 39.0L291.0 54.9L291.4 56.1C292.3 58.7 292.9 59.4 295.0 60.1L296.2 60.6L302.9 60.5C310.2 60.5 310.2 60.5 310.7 59.5C311.0 59.1 311.0 56.8 311.0 40.9L311.0 22.8L311.4 22.4L311.8 22.0L317.6 22.0L323.4 22.1L323.7 22.5C324.0 22.9 324.0 23.5 324.0 46.5L324.0 70.2L323.6 70.6L323.2 71.0L308.4 71.0C300.2 71.0 293.1 70.9 292.6 70.8ZM338.4 70.6L338.0 70.2L338.0 46.5L338.0 22.8L338.4 22.4L338.8 22.0L352.1 22.0L365.4 22.1L367.4 22.7C372.3 24.2 374.2 25.4 375.6 28.5C375.8 29.0 376.0 29.6 376.0 29.9C376.0 30.1 376.2 30.8 376.5 31.4L376.9 32.4L377.0 37.5L377.0 42.5L376.6 42.9L376.2 43.3L370.9 43.3C363.9 43.3 364.4 43.6 364.1 39.3C363.9 36.0 363.5 34.9 362.0 33.6C360.2 32.1 359.4 31.8 354.7 31.6L352.6 31.5L352.0 31.9C351.7 32.2 351.4 32.6 351.3 32.8C351.2 33.0 351.2 41.1 351.2 51.4C351.2 63.3 351.1 69.8 351.0 70.1C350.7 71.0 350.4 71.0 344.4 71.0L338.8 71.0L338.4 70.6ZM464.9 70.8C464.5 70.8 463.4 70.6 462.6 70.4C461.8 70.2 460.7 69.9 460.2 69.9C458.8 69.6 455.6 68.4 453.9 67.5C453.0 67.1 449.8 64.8 449.0 64.1C448.3 63.4 445.0 57.6 445.0 56.9C445.0 56.8 444.8 56.1 444.5 55.5C444.1 54.5 444.0 54.2 444.0 52.8C444.0 51.9 443.9 50.8 443.7 50.2C443.3 48.4 443.2 44.9 443.6 42.5C443.8 41.4 444.0 40.0 444.0 39.5C444.0 38.9 444.1 38.4 444.3 37.9C444.7 37.3 444.9 36.6 445.9 33.8C447.1 30.3 450.2 26.9 453.7 24.9C455.8 23.7 459.3 22.5 461.6 22.2C463.6 21.9 485.4 21.9 486.1 22.2C486.9 22.6 487.0 23.2 487.0 27.3L486.9 30.9L486.5 31.2C486.1 31.6 486.0 31.6 476.7 31.6C467.3 31.7 464.8 31.8 463.8 32.2C461.8 33.1 459.3 35.7 459.1 37.2C459.0 37.5 458.8 38.2 458.6 38.7C458.2 39.6 458.2 39.7 458.4 40.1C458.8 41.0 458.1 41.0 476.8 41.0L494.2 41.0L494.6 41.4L495.0 41.8L495.0 46.3C494.9 50.8 494.9 50.9 494.5 51.2C494.2 51.5 493.5 51.5 477.0 51.4C458.4 51.4 459.0 51.3 458.4 52.2C458.0 52.8 458.1 53.9 458.7 55.5C459.6 57.6 461.8 59.4 464.1 59.8C467.9 60.5 468.7 60.6 477.1 60.6C481.7 60.6 485.7 60.7 486.0 60.8C486.9 60.9 487.0 61.3 487.0 66.0L487.0 70.2L486.6 70.6L486.2 71.0L476.0 71.0C470.3 71.0 465.4 70.9 464.9 70.8ZM558.4 70.6L558.0 70.2L558.0 46.7C558.0 29.6 558.1 23.1 558.2 22.8C558.5 22.0 558.4 22.0 574.4 22.0L589.6 22.1L591.7 22.6C597.6 24.2 600.1 26.1 602.3 30.9C603.0 32.3 603.0 32.5 603.0 33.9C603.0 34.9 603.1 35.9 603.4 36.8C603.7 38.1 603.7 38.3 603.8 54.0L603.9 70.0L603.4 70.4L603.0 70.9L597.2 70.9L591.3 70.9L590.9 70.5C590.3 69.8 590.3 68.6 590.3 52.6C590.4 39.4 590.3 38.0 590.1 36.8C589.8 35.4 589.2 34.4 588.0 33.2C586.5 31.7 586.7 31.8 579.3 31.7C572.5 31.6 572.1 31.6 571.5 32.3L571.1 32.7L571.0 51.5L570.9 70.4L570.5 70.7C570.2 71.0 569.8 71.0 564.5 71.0L558.8 71.0L558.4 70.6ZM418.8 60.3C419.7 59.7 419.7 60.0 419.7 45.9L419.7 32.6L419.1 32.2L418.6 31.7L413.0 31.7C406.0 31.7 404.2 31.9 403.1 32.7C402.7 33.0 401.9 33.5 401.5 33.8C401.0 34.1 400.4 34.5 400.2 34.7C398.9 35.9 397.0 39.1 397.0 40.2C397.0 40.5 396.8 41.8 396.6 43.2C396.1 45.9 396.1 47.5 396.7 49.8C396.8 50.6 397.0 51.6 397.0 52.0C397.0 54.5 399.8 58.2 402.6 59.3C403.7 59.8 405.9 60.3 407.4 60.6C407.7 60.6 410.3 60.6 413.2 60.6C417.9 60.6 418.5 60.6 418.8 60.3ZM42.3 58.2C44.2 57.3 45.2 56.3 46.2 54.4C47.1 52.5 47.3 50.4 46.7 48.7C46.5 48.2 46.2 47.4 46.1 47.0C45.6 45.6 43.9 44.1 41.3 43.2C41.1 43.1 36.2 43.0 29.1 43.0C16.4 42.9 16.7 42.9 16.3 43.8C16.1 44.4 16.1 57.7 16.4 58.2C16.7 59.0 16.7 59.0 29.1 58.9L40.9 58.9L42.3 58.2ZM41.1 30.4C43.9 29.5 45.5 28.2 46.0 26.6C46.1 26.2 46.4 25.5 46.6 25.1C47.2 23.8 47.2 22.0 46.5 20.5C46.3 19.9 45.9 19.1 45.8 18.6C45.4 17.5 43.9 16.2 42.3 15.5C40.7 14.8 38.8 14.7 26.2 14.7C16.8 14.8 16.8 14.8 16.3 15.7C16.2 15.9 16.1 18.2 16.1 22.8C16.1 29.0 16.1 29.7 16.4 30.1C17.0 31.0 16.9 31.0 28.6 31.0L39.4 31.0L41.1 30.4ZM76.8 15.8C74.0 15.8 74.0 15.7 73.5 15.3L73.1 14.8L73.0 9.8C73.0 4.2 73.0 3.7 73.8 3.3C74.5 2.9 85.1 2.9 85.8 3.2C86.6 3.6 86.6 4.1 86.6 9.4C86.7 16.2 86.9 15.8 82.4 15.9C80.9 15.9 78.3 15.9 76.8 15.8Z";
const LOGO_BARS=[[122.5,2.2,73.8,11.7],[277.0,2.3,327.3,11.5],[443.0,81.0,161.0,11.3],[1.8,81.2,375.8,11.2]];
const logo=(txt,cls='')=>`<svg class="${cls}" viewBox="0 0 606 94" role="img" aria-label="Bike Surgeon">${LOGO_BARS.map(r=>`<rect x="${r[0]}" y="${r[1]}" width="${r[2]}" height="${r[3]}" fill="#F8C018"/>`).join('')}<path d="${LOGO_PATH}" fill="${txt}" fill-rule="evenodd"/></svg>`;
const I_portal={
 dash:'<rect x="3" y="3" width="7" height="9" rx="1"/><rect x="14" y="3" width="7" height="5" rx="1"/><rect x="14" y="12" width="7" height="9" rx="1"/><rect x="3" y="16" width="7" height="5" rx="1"/>',
 bike:'<circle cx="5.5" cy="17.5" r="3.5"/><circle cx="18.5" cy="17.5" r="3.5"/><path d="M15 6a1 1 0 1 0 0-2 1 1 0 0 0 0 2zm-3 11.5V14l-3-3 4-3 2 3h2"/>',
 wrench:'<path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.8-3.8a6 6 0 0 1-7.9 7.9l-6.9 6.9a2.1 2.1 0 0 1-3-3l6.9-6.9a6 6 0 0 1 7.9-7.9z"/>',
 cam:'<path d="m16 13 5.2 3.5a.5.5 0 0 0 .8-.4V7.9a.5.5 0 0 0-.8-.4L16 11"/><rect x="2" y="6" width="14" height="12" rx="2"/>',
 truck:'<path d="M14 18V6a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2v11a1 1 0 0 0 1 1h2M15 18H9M19 18h2a1 1 0 0 0 1-1v-3.6a1 1 0 0 0-.2-.6l-3.5-4.4A1 1 0 0 0 17.5 8H14"/><circle cx="17" cy="18" r="2"/><circle cx="7" cy="18" r="2"/>',
 box:'<path d="M21 8 12 3 3 8v8l9 5 9-5z"/><path d="m3 8 9 5 9-5M12 13v8"/>',
 users:'<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.9M16 3.1a4 4 0 0 1 0 7.8"/>',
 chart:'<path d="M3 3v18h18"/><path d="M18 17V9M13 17V5M8 17v-3"/>',
 receipt:'<path d="M4 2v20l3-2 3 2 2-2 2 2 3-2 3 2V2l-3 2-3-2-2 2-2-2-3 2z"/><path d="M8 9h8M8 13h6"/>',
 sliders:'<path d="M21 4h-7M10 4H3M21 12h-9M8 12H3M21 20h-5M12 20H3M14 2v4M8 10v4M16 18v4"/>',
 search:'<circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/>',
 bell:'<path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.9 1.9 0 0 0 3.4 0"/>',
 chev:'<path d="m9 18 6-6-6-6"/>', back:'<path d="m15 18-6-6 6-6"/>',
 check:'<path d="M20 6 9 17l-5-5"/>', phone:'<path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1 1 .4 1.9.7 2.8a2 2 0 0 1-.5 2.1L8 9.9a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.4c.9.3 1.8.6 2.8.7a2 2 0 0 1 1.7 2z"/>',
 msg:'<path d="M7.9 20A9 9 0 1 0 4 16.1L2 22z"/>', menu:'<path d="M4 6h16M4 12h16M4 18h16"/>', x:'<path d="M18 6 6 18M6 6l12 12"/>',
 doc:'<path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7z"/><path d="M14 2v4a2 2 0 0 0 2 2h4M8 13h8M8 17h5"/>',
 user:'<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>', lock:'<rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>',
 page:'<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M3 9h18"/>', moon:'<path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9z"/>', clock:'<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>', refresh:'<path d="M3 12a9 9 0 0 1 15-6.7L21 8M21 3v5h-5M21 12a9 9 0 0 1-15 6.7L3 16M3 21v-5h5"/>'};
const I_admin={
 home:'<path d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z"/>',
 receipt:'<path d="M4 2v20l3-2 3 2 2-2 2 2 3-2 3 2V2l-3 2-3-2-2 2-2-2-3 2z"/><path d="M8 9h8M8 13h6"/>',
 wrench:'<path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.8-3.8a6 6 0 0 1-7.9 7.9l-6.9 6.9a2.1 2.1 0 0 1-3-3l6.9-6.9a6 6 0 0 1 7.9-7.9z"/>',
 users:'<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.9M16 3.1a4 4 0 0 1 0 7.8"/>',
 phone:'<path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1 1 .4 1.9.7 2.8a2 2 0 0 1-.5 2.1L8 9.9a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.4c.9.3 1.8.6 2.8.7a2 2 0 0 1 1.7 2z"/>',
 box:'<path d="M21 8 12 3 3 8v8l9 5 9-5z"/><path d="m3 8 9 5 9-5M12 13v8"/>',
 chart:'<path d="M3 3v18h18"/><path d="M18 17V9M13 17V5M8 17v-3"/>',
 gear:'<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>',
 search:'<circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/>',
 bell:'<path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.9 1.9 0 0 0 3.4 0"/>',
 plus:'<path d="M12 5v14M5 12h14"/>', chev:'<path d="m9 18 6-6-6-6"/>', down:'<path d="m6 9 6 6 6-6"/>', back:'<path d="m15 18-6-6 6-6"/>',
 x:'<path d="M18 6 6 18M6 6l12 12"/>', menu:'<path d="M4 6h16M4 12h16M4 18h16"/>', check:'<path d="M20 6 9 17l-5-5"/>',
 clock:'<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>', alert:'<path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"/><path d="M12 9v4M12 17h.01"/>',
 bike:'<circle cx="5.5" cy="17.5" r="3.5"/><circle cx="18.5" cy="17.5" r="3.5"/><path d="M15 6a1 1 0 1 0 0-2 1 1 0 0 0 0 2zm-3 11.5V14l-3-3 4-3 2 3h2"/>',
 download:'<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M7 10l5 5 5-5M12 15V3"/>', upload:'<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M17 8l-5-5-5 5M12 3v12"/>', cam:'<path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"/><circle cx="12" cy="13" r="4"/>',
 printer:'<path d="M6 9V2h12v7M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><rect x="6" y="14" width="12" height="8"/>',
 msg:'<path d="M7.9 20A9 9 0 1 0 4 16.1L2 22z"/>', undo:'<path d="M9 14 4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/>',
 truck:'<path d="M14 18V6a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2v11a1 1 0 0 0 1 1h2M15 18H9M19 18h2a1 1 0 0 0 1-1v-3.6a1 1 0 0 0-.2-.6l-3.5-4.4A1 1 0 0 0 17.5 8H14"/><circle cx="17" cy="18" r="2"/><circle cx="7" cy="18" r="2"/>',
 cart:'<circle cx="8" cy="21" r="1"/><circle cx="19" cy="21" r="1"/><path d="M2 2h2.6l2.7 12.4a2 2 0 0 0 2 1.6h9.7a2 2 0 0 0 2-1.6L23 6H6"/>',
 shield:'<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/>', lock:'<rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>',
 star:'<path d="m12 2 3.1 6.3 6.9 1-5 4.9 1.2 6.8L12 17.8 5.8 21l1.2-6.8-5-4.9 6.9-1z"/>', cal:'<rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/>',
 swap:'<path d="M16 3h5v5M4 20 21 3M21 16v5h-5M15 15l6 6M4 4l5 5"/>', filter:'<path d="M22 3H2l8 9.5V19l4 2v-8.5z"/>', more:'<circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/><circle cx="5" cy="12" r="1"/>',
 tag:'<path d="M20.6 13.4 13.4 20.6a2 2 0 0 1-2.8 0L2 12V2h10l8.6 8.6a2 2 0 0 1 0 2.8z"/><circle cx="7" cy="7" r="1.5"/>', doc:'<path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7z"/><path d="M14 2v4a2 2 0 0 0 2 2h4M8 13h8M8 17h5"/>',
 user:'<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>', wallet:'<path d="M20 7V5a2 2 0 0 0-2-2H5a2 2 0 0 0 0 4h15a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H5a2 2 0 0 1-2-2V5"/><path d="M16 14h.01"/>'};
const I={...I_admin,...I_portal};
I.target='<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1"/>';
const ic=(n,cls='i')=>`<svg class="${cls}" viewBox="0 0 24 24">${I[n]||I.doc}</svg>`;
const esc=s=>String(s??'').replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const inr=(n,d=0)=>(n<0?'−₹':'₹')+Math.abs(Number(n||0)).toLocaleString('en-IN',{minimumFractionDigits:d,maximumFractionDigits:d});
const pill=(t,c)=>`<span class="pill p-${c}">${esc(t)}</span>`;
const av=(ini,col,size=34)=>`<span class="avatar p-${col}" style="width:${size}px;height:${size}px">${esc(ini)}</span>`;
const initials=n=>{const w=String(n).replace(/[^A-Za-z ]/g,' ').trim().split(/\s+/);return ((w[0]||'')[0]||'').toUpperCase()+(w[1]?w[1][0]:(w[0]||'').slice(1,2)).toUpperCase();};

// ---------------- Bike Surgeon Inventory · same building blocks as the other portals
I.scan='<path d="M3 7V5a2 2 0 0 1 2-2h2M17 3h2a2 2 0 0 1 2 2v2M21 17v2a2 2 0 0 1-2 2h-2M7 21H5a2 2 0 0 1-2-2v-2M7 8v8M11 8v8M15 8v8M18 8v8"/>';
I.layers='<path d="m12 2 10 5-10 5L2 7z"/><path d="m2 17 10 5 10-5M2 12l10 5 10-5"/>';
I.camera='<path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3z"/><circle cx="12" cy="13" r="3"/>';
I.list='<path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/>';
I.pencil='<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/>';
const BOOTED=BOOT;let S=BOOT;const ME_U=S.me;
const ROLE=ME_U.role,BOSS=ROLE==='owner'||ROLE==='manager',STAFF=BOSS||ROLE==='store',COST=BOSS||ROLE==='accountant',OWNER=ROLE==='owner',PAYS=BOSS||ROLE==='accountant';
const CASH=ROLE==='cashier',SUP=ROLE==='supervisor',CTR=ROLE==='counter',NEWROLE=CASH||SUP||CTR,UPL=PAYS||CASH;   // Inventory 2.0 roles see only their own pages
const LOOK=CTR||SUP||CASH;   // counter staff (Sam 3 Dec), the supervisor (Sam 8 Dec) and the cashier (Sam 16 Dec) look parts up: the parts list and a part's page, search, stock, rack, MRP; read only, no cost
// Sam 16 Dec 12:04 PM IST: every Inventory login changes a part's MRP from its page (pencil on MRP); The Moto Lab keeps Edit product
const MRPED=p=>!!p&&!!p.active&&p.store!=='ML';
// Sam 16 Dec 1:11 PM IST: a stock pencil next to the MRP one (pieces that came in, or the counted number)
const STKED=MRPED;
const STK_WHY=['Came without a bill','Found on the rack','Counted the rack','Damaged','Lost / missing','Wrong entry','Other'];
const ONLY=ME_U.only||'';
const ADDINV=Array.isArray(ME_U.addInv)?ME_U.addInv:[];   // Sam 19 Dec: the parts lists this login adds into on Add inventory (Saniya, the manager, the owner; server: mladd.may)   // Sam 8 Dec: a login kept to one store (Mehek: only The Moto Lab); the server keeps it too
const UI={route:'dash',param:null,store:ONLY||'BS',menu:false,nt:false,q:'',f:'',brand:'',sort:'name',page:1,sel:new Set(),tab:''};
let OV=null,DATA=null,BUSY=false,ALERTS=null,LASTERR=null;
const root=document.getElementById('root');
const num=v=>Number(String(v??'').replace(/[₹,\s]/g,''))||0;
const qs=o=>Object.entries(o).filter(([,v])=>v!==''&&v!=null&&v!==false).map(([k,v])=>`${k}=${encodeURIComponent(v)}`).join('&');
const dmy=s=>{if(!s)return '—';const m=String(s).match(/^(\d{4})-(\d{2})-(\d{2})(?: (\d{2}:\d{2}))?/);if(!m)return esc(s);const MON=['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];return `${+m[3]} ${MON[+m[2]-1]} ${m[1]}${m[4]?' · '+m[4]:''}`;};
const val=id=>{const el=document.getElementById(id);return el?(el.type==='checkbox'?el.checked:el.value.trim()):'';};
const STORES=()=>ONLY&&S.lists.stores[ONLY]?{[ONLY]:S.lists.stores[ONLY]}:S.lists.stores;
// ---- the billing link (server/billing.js): a live store is read straight from its billing every few seconds, so its parts,
// stock and prices change there only (until switch day); the Bike Pharma restock pieces go into the Bike Surgeon billing too
const LV=()=>S.live||{on:false};
const isLive=s=>!!(LV().on&&LV().stores&&LV().stores[s]);
const lockedS=s=>isLive(s)||(s==='BP'&&!!LV().on);
const freeStores=()=>Object.keys(STORES()).filter(s=>!lockedS(s));
const liveAt=()=>LV().sec?`checked ${LV().sec}`:'';
function liveBar(s){if(!lockedS(s))return '';const x=(LV().stores||{})[s==='BP'?'BS':s]||{};const wait=!x.ok&&!x.at&&!x.err,bad=!x.ok&&!wait;
 return bad?`<div class="livebar bad" role="status">${ic('alert')}<span class="cell2"><b>The last read did not work <small class="muted" data-live-at>${esc(liveAt())}</small></b>${x.err?`<small>${esc(x.err)}</small>`:''}</span></div>`:'';}
const WHY={'sale':['Sale','blue'],'sale-cancel':['Bill cancelled','gray'],'stock-in':['Stock in','green'],'transfer-in':['From RNR','teal'],'transfer-out':['To RNR','violet'],'count':['Rack check','orange'],'reduce':['Stock cut','red'],'return-in':['Customer return','teal'],'vendor-return':['Back to vendor','violet'],'edit':['Rows joined','gray'],'import':['Old site','gray'],'workshop':['Workshop','blue'],'billing':['Billing','blue']};
const whyPill=w=>{const x=WHY[w]||[w,'gray'];return pill(x[0],x[1]);};
const stockPill=p=>p.stock<0?pill(`${p.stock} below 0`,'red'):p.stock===0?pill('Out','red'):p.low?pill(`${p.stock} low`,'orange'):`<b class="num">${p.stock}</b>`;

// ---- API: each change answers {ok,msg}; the page loads fresh data after it
async function api(method,path,body){
 if(BUSY&&method!=='GET')return null;
 if(method!=='GET')BUSY=true;
 LASTERR=null;
 try{const r=await fetch('/api'+path,{method,headers:body!==undefined?{'Content-Type':'application/json'}:{},body:body!==undefined?JSON.stringify(body):undefined});
  if(r.status===401){location.reload();return null;}
  const ct=r.headers.get('content-type')||'';const d=ct.includes('json')?await r.json().catch(()=>({})):await r.text();
  BUSY=false;
  if(!r.ok){LASTERR=d&&typeof d==='object'?d:{};toast((d&&d.error)||'Could not do it. Try again.');if(d&&d.sameId)OV={...(OV||{}),sameId:d.sameId};return null;}
  return d;
 }catch(e){BUSY=false;toast('No connection. Check the internet and try again.');return null;}}
async function refreshState(){const d=await api('GET','/state');if(d)S=d;}
// Sam 4 Dec 2026 (point 1): the big New stock popup, on whatever page the person is. The Supervisor's the moment the cashier
// sends a bill; the Manager's when the Supervisor sends one (or a counter adds stock). Asked every 30 seconds, and again every
// 30 minutes while bills still wait (not while on the New stock pages). When another panel is on screen, the menu shows it.
const NAGR=SUP||ROLE==='manager';
const NAG={ids:new Set(),at:0,first:true};
const NAG_PAGES=SUP?['newstock','fbill']:['pricing','fbill'];
const onScreen=()=>{try{const f=window.top!==window?window.frameElement:null;return !f||f.classList.contains('show');}catch(e){return true;}};
const nagRoute=d=>SUP&&d.bills.length===1?['fbill',d.bills[0].id]:[SUP?'newstock':'pricing'];
const plural=(n,w)=>`${n} ${w}${n===1?'':'s'}`;
const NAG_BTN=()=>ONLY?(SUP?'Open New stock':'Open New stock · price'):SUP?'Open Uploaded bills':'Open Set price';   // Sam 19 Dec 6:36 PM IST: Nagaraj's "New stock" = Uploaded bills, Ganesh's "New stock · price" = Set price
function nagText(d){const n=d.bills.length,it=d.items||0;
 return SUP?{title:`Uploaded bills: ${plural(n,'bill')} to check`,text:`${plural(it,'item')} came on ${n>1?'these bills':'this bill'}. Give each item its counter or section, write a remark where something is not right, then send ${n>1?'each bill':'it'} to the Manager.`}
  :{title:`${ONLY?'New stock':'Set price'}: ${plural(it,'item')} for your price`,text:`${plural(n,'bill')} from the Supervisor${d.bills.some(b=>b.kind==='counter')?' and the counters':''}. Check the MRP, the pieces and the purchase discount, then set the ${ONLY?'selling ':''}price today.`};}
function nagBox(d){const old=document.getElementById('invnag'),t=nagText(d),el=old||document.createElement('div');
 el.className='scrim nagscrim';el.id='invnag';
 el.innerHTML=`<div class="modal nagbox" role="alertdialog" aria-labelledby="invnag-h"><div class="nag-top">${ic('box')}<span>${ONLY?'NEW STOCK':SUP?'UPLOADED BILLS':'SET PRICE'}</span><b class="blink">${d.bills.length}</b></div>
  <h2 id="invnag-h">${esc(t.title)}</h2><p class="muted" style="margin:0">${esc(t.text)}</p>
  <div class="nag-list">${d.bills.slice(0,8).map(b=>{const n=SUP?b.items:b.waiting;return `<button type="button" class="nag-b" data-nag="${b.id}"><span class="cell2"><b>${esc(b.vendor)}</b><small>${[b.invNo&&esc(b.invNo),plural(n,'item'),b.remarks&&plural(b.remarks,'remark'),b.files&&'bill photo',b.by&&`by ${esc(b.by)}`].filter(Boolean).join(' · ')}</small></span><small class="muted">${esc(dmy(b.at))}</small>${ic('chev')}</button>`;}).join('')}${d.bills.length>8?`<small class="muted">and ${d.bills.length-8} more</small>`:''}</div>
  <div class="row"><button type="button" class="btn pri" data-nag-go>${ic('check')} ${NAG_BTN()}</button><button type="button" class="btn" data-nag-x>Later</button></div></div>`;
 if(!old)document.body.appendChild(el);
 el.onclick=e=>{const b=e.target.closest('[data-nag],[data-nag-go],[data-nag-x]');if(!b)return;el.remove();NAG.at=Date.now();if(b.hasAttribute('data-nag-x'))return;
  if(b.hasAttribute('data-nag-go')){const r=nagRoute(d);go(r[0],r[1]);return;}go(SUP?'fbill':'pricing',b.dataset.nag);};}
async function nagTick(){if(!NAGR||document.hidden)return;let d=null;
 try{const r=await fetch('/api/flow/nag',{cache:'no-store'});if(!r.ok)return;d=await r.json();}catch(e){return;}
 if(!d||!Array.isArray(d.bills))return;
 const fresh=d.bills.some(b=>!NAG.ids.has(b.id)),first=NAG.first;NAG.ids=new Set(d.bills.map(b=>b.id));NAG.first=false;
 const box=document.getElementById('invnag');
 if(!d.bills.length){if(box)box.remove();return;}
 if(fresh&&!first){await refreshState();const s=document.getElementById('side');if(s)s.outerHTML=sidebar();}   // the menu's counts
 if(box){nagBox(d);return;}
 const see=onScreen(),work=see&&NAG_PAGES.includes(UI.route);
 if(first&&work){NAG.at=Date.now();return;}   // opened right on the New stock page (the menu's popup, a link)
 if(!fresh&&(work||Date.now()-NAG.at<30*60000))return;
 NAG.at=Date.now();
 if(see){nagBox(d);return;}
 try{const t=nagText(d),r=nagRoute(d);parent.postMessage({bsNag:{title:`Inventory · ${t.title}`,text:t.text,button:NAG_BTN(),route:r[1]!=null?`${r[0]}-${r[1]}`:r[0]}},location.origin);}catch(e){}}
addEventListener('message',e=>{if(e.origin!==location.origin||!e.data||typeof e.data.bsGo!=='string')return;const g=e.data.bsGo,k=g.match(/^stock-add-([0-9a-f]{24})$/),f=g.match(/^(fbill|pricing)-(\d+)$/);
 if(k){if(routeOk('stockadd'))go('stockadd',k[1]);return;}{const m=g.match(/^mledit-(\d+)$/);if(m){mlEditNo(m[1]);return;}}if(f){if(routeOk(f[1]))go(f[1],f[2]);return;}if(ROUTES[g]&&routeOk(g))go(g);});
// the billing link: every 4 seconds a tiny question; when the billing changed, the open stock page loads again (not while
// someone types or a form is open: then right after)
const LIVE_PAGES=['dash','parts','nophoto','part','reorder','moves','datacheck'];let LIVE_DIRTY=false;
async function liveTick(){if(document.hidden||BUSY)return;let d=null;
 try{const r=await fetch('/api/live',{cache:'no-store'});if(r.status===401){location.reload();return;}if(r.ok)d=await r.json();}catch(e){return;}
 if(!d||typeof d!=='object')return;if(d.ver!==LV().ver)LIVE_DIRTY=true;S.live=d;
 document.querySelectorAll('[data-live-at]').forEach(el=>{el.textContent=liveAt();});
 const a=document.activeElement;if(!LIVE_DIRTY||OV||UI.nt||!LIVE_PAGES.includes(UI.route)||(a&&/^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName)))return;
 LIVE_DIRTY=false;await refreshState();await load();}
if(LV().on)setInterval(liveTick,4000);
if(NAGR){setInterval(nagTick,30000);document.addEventListener('visibilitychange',()=>{if(!document.hidden)nagTick();});setTimeout(nagTick,900);}
// a change, then fresh state and the page again
async function act(method,path,body,after){const d=await api(method,path,body);if(!d)return null;if(d.msg)toast(d.msg);OV=null;await refreshState();if(after)await after(d);else await load();return d;}
function toast(t){const el=document.createElement('div');el.className='toast';el.textContent=t;el.setAttribute('role','status');document.body.appendChild(el);setTimeout(()=>el.remove(),3200);}

// ---- navigation
const NAV_ALL=[
 ['STOCK',[['dash','Dashboard','dash'],['parts','Parts list','box'],['add','Add part','plus'],['stockin','Stock in (vendor bill)','truck'],['reorder','Low stock & reorder','alert',()=>(S.kpis[UI.store]||{}).alertLow],['orders','Daily order sheet','cal',()=>S.kpis.orders]]],
 ['CHECKS',[['counts','Rack checks','scan',()=>S.kpis.counts],['nophoto','Parts without photo','camera'],['webcheck','Internet photos','camera',()=>(S.kpis[UI.store]||{}).webCheck],['datacheck','Data check','shield'],['moves','Stock log','list']]],
 [SUP?'INVENTORY LIST':ONLY?'NEW STOCK':'BIKE PHARMA RESTOCK',[['upload','Upload vendor bill','upload'],['myup',CASH?'My uploads':'Upload history','doc'],['newstock',SUP?'Uploaded bills':'Uploaded bills · Supervisor','box',()=>(S.flow||{badges:{}}).badges.newStock,'blink'],['pricing','Set price','tag',()=>(S.flow||{badges:{}}).badges.pricing,'blink'],['counter',CTR?'My counter':'Counters','layers',()=>(S.flow||{badges:{}}).badges.counter],['ctradd','Add inventory','plus'],['tracker','Restock tracker','clock']]],
 ['MONEY',[['dues','Dues & payments','wallet',()=>(S.flow||{badges:{}}).badges.dues],['paycal','Payment calendar','cal'],['vendors','Vendors','users'],['bills','Vendor bills','receipt',()=>S.kpis.vendors.lateBills]]],
 ['MORE',[['transfers','Transfers DVG ⇄ RNR','swap'],['reports','Reports & sheets','chart'],['settings',NEWROLE?'My PIN':'Settings','gear']]],
];
// Sam 8 Dec 11:14 PM IST ("इन्वेंटरी एक जगह दिखना चाहिए पूरा, पार्ट ऐड इन्वेंटरी वगैरह प्रॉपरली"): The Moto Lab's manager gets the
// inventory in one place on top: the parts list (double-click a part = Edit Product), Add inventory, low stock, the order sheet
// and the stock log; then the checks, the new stock of vendor bills, money and more
const NAV=ONLY==='ML'?[
 ['INVENTORY',[['dash','Dashboard','dash'],['parts','Parts list','box'],['ctradd','Add inventory','plus'],['reorder','Low stock & reorder','alert',()=>(S.kpis[UI.store]||{}).alertLow],['orders','Daily order sheet','cal',()=>S.kpis.orders],['moves','Stock log','list']]],
 ['CHECKS',[['counts','Rack checks','scan',()=>S.kpis.counts],['nophoto','Parts without photo','camera'],['webcheck','Internet photos','camera',()=>(S.kpis[UI.store]||{}).webCheck],['datacheck','Data check','shield']]],
 ['NEW STOCK',[['upload','Upload vendor bill','upload'],['myup','Uploaded bills','doc'],['newstock','New stock','box',()=>(S.flow||{badges:{}}).badges.newStock,'blink'],['pricing','New stock · price','tag',()=>(S.flow||{badges:{}}).badges.pricing,'blink'],['tracker','Restock tracker','clock']]],
 NAV_ALL.find(g=>g[0]==='MONEY'),
 ['MORE',[['reports','Reports & sheets','chart'],['settings','Settings','gear']]],
]:NAV_ALL;
function sidebar(){
 return `<aside class="side ${UI.menu?'open':''}" id="side"><button class="brand" data-go="dash">${logo('#FFFFFF')}<small>Inventory · ${esc(STORES()[UI.store])}</small></button>
 ${NAV.map(([g,all])=>{const items=all.filter(x=>routeOk(x[0]));return items.length?`<nav class="navg" aria-label="${g}"><h4>${g}</h4>${items.map(([r,l,i,b,c])=>{const n=b?b():0;return `<button class="nav ${UI.route===r?'on':''}" data-go="${r}">${ic(i)}<span>${l}</span>${n?`<span class="badge ${c||''}">${n}</span>`:''}</button>`;}).join('')}</nav>`:'';}).join('')}
 <button class="me" data-act="logout" title="Sign out"><span class="avatar">${esc(initials(ME_U.name))}</span><span><b>${esc(ME_U.name)}</b><span>${esc(ME_U.roleLabel)} · Sign out</span></span></button></aside>`;}
function storeSeg(){if(ONLY)return '';return `<div class="seg" role="group" aria-label="Store">${Object.entries(STORES()).filter(([k])=>!(k==='BP'&&LV().on)).map(([k,l])=>`<button class="${UI.store===k?'on':''}" data-act="store" data-s="${k}">${esc(l)}</button>`).join('')}</div>`;}
function topbar(title,sub,right='',pre=''){
 return `<div class="top"><div><h1>${title}</h1><p>${sub}</p></div><div class="tools" style="position:relative">${pre}
 ${NEWROLE&&!LOOK?'':`<form class="search" data-form="scan" style="cursor:text" role="search">${ic('scan')}<input id="scanq" class="" style="border:0;background:none;outline:none;flex:1;min-width:0" placeholder="Scan barcode or type part no. / name" autocomplete="off"><span class="kbd">Enter</span></form>`}
 <button class="iconbtn" data-act="nt" aria-label="Alerts">${ic('bell')}${S.unseen?'<span class="dot"></span>':''}</button>${right}
 ${UI.nt?`<div class="notif">${ALERTS===null?'<div class="empty">Loading…</div>':ALERTS.length?ALERTS.slice(0,30).map(a=>`<button data-act="alert" data-k="${esc(a.kind)}" data-ref="${esc(a.ref)}"><b style="font-size:13px">${a.seen?'':'● '}${esc(dmy(a.at))}</b><br><small class="muted">${esc(a.text)}</small></button>`).join(''):'<div class="empty">No alerts</div>'}</div>`:''}</div></div>`;}
function shell(page){
 root.innerHTML=`<div class="mobilebar">${logo('#FFFFFF','logo')}<div class="row"><button data-act="nt" aria-label="Alerts">${ic('bell')}</button><button data-act="menu" aria-label="Menu">${ic('menu')}</button></div></div><div class="app">${sidebar()}<main class="main">${page}</main></div>${overlay()}`;}
function go(route,param){{const nb=document.getElementById('invnag');if(nb)nb.remove();}if(route!==UI.route||String(param??'')!==String(UI.param??'')){KEEP={};UI.plink={};}UI.route=route;UI.param=param??null;UI.menu=false;UI.nt=false;OV=null;UI.page=1;UI.sel=new Set();
 try{history.replaceState(null,'','#'+route+(param!=null?'/'+encodeURIComponent(param):''))}catch(e){}
 load();window.scrollTo(0,0);}
async function load(){
 if(!ROUTES[UI.route]||!routeOk(UI.route)){UI.route=HOME;UI.param=null;}
 if(ONLY)UI.store=ONLY;
 if(UI.store==='BP'&&LV().on)UI.store='BS';
 const r=ROUTES[UI.route];
 try{DATA=r.data?await r.data():null;}catch(e){DATA=null;}
 render();}
let KEEP={};   // 4 Dec: what is typed on New stock (data-keep) stays through a re-draw and a fresh load of the same page
function render(){const f=document.activeElement&&document.activeElement.id;let pos=null,end=null;try{if(f){pos=document.activeElement.selectionStart;end=document.activeElement.selectionEnd;}}catch(e){}
 document.querySelectorAll('[data-keep]').forEach(el=>{if(el.readOnly||el.disabled)return;KEEP[el.id]={v:el.type==='checkbox'?el.checked:el.value,d:el.dataset.dirty==='1'};});
 shell((ROUTES[UI.route]||ROUTES[HOME]).view(DATA));
 for(const [id,k] of Object.entries(KEEP)){const el=document.getElementById(id);if(!el||!el.hasAttribute('data-keep')||el.readOnly||el.disabled)continue;if(el.type==='checkbox')el.checked=k.v;else el.value=k.v;if(k.d)el.dataset.dirty='1';}
 if(UI.route==='pricing'){document.querySelectorAll('[data-prow]').forEach(r=>priceLive(r.dataset.prow));pbSync();document.querySelectorAll('input[id^="ppn-"]').forEach(el=>el.classList.toggle('need',!el.value.trim()));}
 if(UI.route==='fbill')document.querySelectorAll('[data-arow]').forEach(r=>remChips(r.dataset.arow));
 if(f){const el=document.getElementById(f);if(el&&(el.tagName==='INPUT'||el.tagName==='TEXTAREA')){el.focus();try{if(pos!=null)el.setSelectionRange(pos,end??pos)}catch(e){}}}}

// ---- small blocks
const kpi=(l,v,n,goTo)=>`<${goTo?`button class="kpi" data-go="${goTo}"`:'div class="kpi"'}><span class="l">${l}</span><span class="v${String(v).replace(/<[^>]*>/g,'').length>9?' long':''}">${v}</span>${n?`<span class="n">${n}</span>`:''}</${goTo?'button':'div'}>`;
const table=(head,rows,empty='Nothing here')=>rows.length?`<div class="tablewrap"><table><thead><tr>${head.map(h=>`<th>${h}</th>`).join('')}</tr></thead><tbody>${rows.join('')}</tbody></table></div>`:`<div class="empty">${empty}</div>`;
const card=(title,body,right='',sub='')=>`<section class="card"><div class="card-h"><h2>${title}${sub?`<span class="sub">${sub}</span>`:''}</h2><div class="row">${right}</div></div>${body}</section>`;
const partCell=p=>`<div class="cell2"><b>${esc(p.name)}</b><small><span class="mono">${esc(p.pno)}</span>${p.model?' · '+esc(p.model):''}${p.brand?' · '+esc(p.brand):''}</small></div>`;
const field=(id,label,v='',o={})=>`<label class="field" for="${id}">${label}${o.type==='select'?`<select class="sel" id="${id}">${o.opts.map(x=>{const [k,l]=Array.isArray(x)?x:[x,x];return `<option value="${esc(k)}" ${String(k)===String(v)?'selected':''}>${esc(l)}</option>`;}).join('')}</select>`:o.type==='area'?`<textarea class="inp" id="${id}" rows="${o.rows||3}" placeholder="${esc(o.ph||'')}">${esc(v)}</textarea>`:o.type==='check'?`<span class="row" style="font-weight:500"><input type="checkbox" id="${id}" ${v?'checked':''}> ${esc(o.text||'')}</span>`:`<input class="inp" id="${id}" value="${esc(v??'')}" placeholder="${esc(o.ph||'')}" ${o.num?'inputmode="decimal"':''} ${o.type?`type="${o.type}"`:''} ${o.list?`list="${o.list}"`:''} autocomplete="off">`}</label>`;
const grid=(cols,html)=>`<div class="grid" style="grid-template-columns:repeat(auto-fit,minmax(${cols}px,1fr))">${html}</div>`;
const modal=(title,body,form,wide)=>`<div class="scrim" data-act="close-ov"><form class="modal ${wide?'wide':''}" data-stop data-form="${form}" novalidate><div class="between" style="flex-wrap:nowrap;align-items:flex-start"><h2 style="font-size:18px;min-width:0">${title}</h2><button type="button" class="btn" data-act="close-ov" aria-label="Close" style="flex:none">${ic('x')}</button></div>${body}</form></div>`;
const exportBtn=(kind,params={})=>`<a class="btn" href="/api/export/${kind}.csv?${qs(params)}" download>${ic('download')} CSV</a>`;

// ---------------- pages
const ROUTES={};
ROUTES.dash={data:async()=>{const [m,o,b]=await Promise.all([api('GET',`/moves?${qs({store:UI.store,limit:12})}`),api('GET','/orders'),api('GET','/bills?late=1')]);return {moves:(m||{}).moves||[],orders:o||{rows:[],late:[]},late:(b||{}).bills||[]};},
 view:d=>{const k=S.kpis[UI.store];const v=S.kpis.vendors;
 return `${topbar(`${greet()} ${esc(ME_U.name.split(' ')[0])}`,`${esc(S.clock.long)} · ${esc(STORES()[UI.store])}`,storeSeg())}${liveBar(UI.store)}
 <div class="kpis">${kpi('Parts in the list',k.parts.toLocaleString('en-IN'),`${k.pcs.toLocaleString('en-IN')} pieces in stock`,'parts')}${kpi('Stock value at MRP',inr(k.mrpValue),COST&&k.costValue!=null?`At cost ${inr(k.costValue)}`:'')}${kpi('Low stock',(k.alertLow||0).toLocaleString('en-IN'),`${(k.out||0).toLocaleString('en-IN')} out of stock`,'reorder')}${kpi('Without photo',k.noPhoto.toLocaleString('en-IN'),'Add 1 to 6 photos','nophoto')}${k.webCheck?kpi('Internet photos to check',k.webCheck.toLocaleString('en-IN'),'Right or Wrong, one tap','webcheck'):''}${kpi('Dead stock (90 days)',k.dead.toLocaleString('en-IN'),'In stock, no sale','reports')}${k.neg?kpi('Below 0',k.neg,'Count these racks','datacheck'):''}${PAYS?kpi('Vendor dues',inr(v.due),v.lateBills?`${v.lateBills} late · ${inr(v.late)}`:'Nothing late','bills'):''}</div>
 <div class="grid g2">${card('Latest stock moves',table(['When','Part','Move','Qty','Stock','By'],d.moves.map(m=>`<tr class="click" data-act="part" data-id="${m.part}"><td class="mono" style="white-space:nowrap">${esc(dmy(m.at))}</td><td>${partCell(m)}</td><td>${whyPill(m.why)}<br><small class="muted">${esc(m.ref)}</small></td><td class="num"><b>${m.qty>0?'+':''}${m.qty}</b></td><td class="num">${m.after}</td><td>${esc(m.who)}</td></tr>`),'No moves yet'),`<button class="link" data-go="moves">Stock log ${ic('chev')}</button>`)}
 <div class="grid">${card('Order sheet today',`<div class="list">${d.orders.rows.filter(o=>['pending','partial'].includes(o.status)).slice(0,8).map(o=>`<div class="between"><span class="cell2"><b>${esc(o.name)}</b><small>${esc(o.vendor||'No vendor yet')}${o.promise?' · promised '+esc(dmy(o.promise)):''}</small></span>${pill(`${o.got}/${o.qty}`,o.got?'orange':'gray')}</div>`).join('')||'<div class="empty">Nothing waiting</div>'}</div>`,`<button class="link" data-go="orders">Open ${ic('chev')}</button>`)}
 ${PAYS?card('Late vendor bills',`<div class="list">${d.late.slice(0,6).map(b=>`<button class="between jcl" data-act="bill" data-id="${b.id}"><span class="cell2"><b>${esc(b.vendor_name)}</b><small>${esc(b.inv_no)} · due ${esc(dmy(b.due))}</small></span><b class="num">${inr(b.balance)}</b></button>`).join('')||'<div class="empty">Nothing late</div>'}</div>`):''}</div></div>`;}};
function greet(){const h=new Date(S.clock.ms).getHours();return h<12?'Good morning':h<17?'Good afternoon':'Good evening';}

// parts list (server pages it: 19,000+ parts)
const FILTERS=[['','All'],['instock','In stock'],['low','Low'],['out','Out / 0'],['neg','Below 0'],['nophoto','No photo'],['norack','No rack'],['noprice','No MRP'],['dead','Dead 90 days'],['removed','Removed']];
ROUTES.parts={data:()=>api('GET',`/parts?${qs({store:UI.store,q:UI.q,f:UI.f,brand:UI.brand,sort:UI.sort,page:UI.page})}`),view:d=>partsView(d,'Parts list')};
ROUTES.nophoto={data:()=>{UI.f='nophoto';return api('GET',`/parts?${qs({store:UI.store,q:UI.q,f:'nophoto',brand:UI.brand,sort:UI.sort,page:UI.page})}`);},view:d=>partsView(d,'Parts without photo')};
// Sam 14 Dec 2026: photos found on the internet for parts without a photo (server/webphoto.js). Staff look at each one and
// tap Right (it stays) or Wrong (the next picture of the same search comes). "All right on this page" keeps every one shown.
ROUTES.webcheck={data:()=>api('GET',`/parts?${qs({store:UI.store,q:UI.q,f:'webcheck',brand:UI.brand,sort:UI.sort,page:UI.page,size:48})}`),
 view:d=>{d=d||{rows:[],total:0,page:1,pages:1};const ph=p=>p.photos.find(x=>x.web===1);const rows=d.rows.filter(ph);
 return `${topbar('Internet photos to check',`${d.total.toLocaleString('en-IN')} parts · ${esc(STORES()[UI.store])} · found on the internet by part number`,storeSeg())}
 <section class="card"><div class="between" style="flex-wrap:wrap;gap:10px"><small class="muted">Is it the same part? <b>Right</b> keeps the photo. <b>Wrong</b> removes it and shows the next one found.</small>${STAFF&&rows.length?`<button class="btn" data-act="wp-allok">${ic('check')} All right on this page (${rows.length})</button>`:''}</div>
 <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(190px,1fr));gap:12px;margin-top:12px">${rows.map(p=>{const x=ph(p);return `<div style="border:1px solid var(--line);border-radius:14px;padding:10px;display:flex;flex-direction:column;gap:8px;background:#fff">
  <a href="${esc(x.url)}" target="_blank" rel="noopener"><img src="${esc(x.url)}" alt="${esc(p.name)}" loading="lazy" style="width:100%;aspect-ratio:1;object-fit:contain;border-radius:10px;background:#fff"></a>
  <button type="button" class="link" data-act="part" data-id="${p.id}" style="text-align:left">${partCell(p)}</button>
  ${STAFF?`<div class="row" style="gap:6px"><button class="btn sm pri" style="flex:1" data-act="wp-ok" data-pid="${x.id}">${ic('check')} Right</button><button class="btn sm" style="flex:1" data-act="wp-bad" data-id="${p.id}" data-pid="${x.id}">${ic('x')} Wrong</button></div>`:''}</div>`;}).join('')||'<div class="empty" style="grid-column:1/-1">No internet photo is waiting to be checked.</div>'}</div>
 ${d.pages>1?`<div class="row" style="justify-content:center;margin-top:12px">${d.page>1?`<button class="btn" data-act="wp-page" data-p="${d.page-1}">${ic('chev')} Back</button>`:''}<span class="muted">Page ${d.page} of ${d.pages}</span>${d.page<d.pages?`<button class="btn" data-act="wp-page" data-p="${d.page+1}">Next ${ic('chev')}</button>`:''}</div>`:''}</section>`;}};
// Sam 4 Dec 2026 (point 2): a part's pieces by vendor bill ("blocks"); the oldest go out first. View only, for everyone.
const blkTitle=b=>[b.vendor,b.billNo||b.vno,b.date&&dmy(b.date),b.qty!=null&&`${b.qty} came`,`${b.left} left`,b.disc!=null&&`${b.disc} % off MRP`].filter(Boolean).join(' · ');
function blkChips(x){if(!x)return '';const list=[...(x.old>0?[{old:1,left:x.old}]:[]),...(x.now||[])];if(!list.length)return '';
 return `<span class="blks">${list.slice(0,3).map((b,i)=>`<span class="blk${i===0?' next':''}" title="${esc((b.old?`Old stock · ${b.left} left`:blkTitle(b))+(i===0?' · goes out next':''))}">${b.old?`Old stock · ${b.left}`:`${esc(String(b.vendor).slice(0,22))} · ${b.left}${b.disc!=null?` · ${esc(b.disc)}%`:''}`}</span>`).join('')}${list.length>3?`<span class="blk more">+${list.length-3} more</span>`:''}</span>`;}
function blocksCard(x,p){if(!x)return '';const rows=[...(x.old>0?[{key:'old',vendor:'Old stock',left:x.old,old:1}]:[]),...(x.blocks||[])];if(!rows.length)return '';
 const sub=b=>b.old?'Pieces from before the first vendor bill':[b.billNo||b.vno,b.date&&dmy(b.date),b.qty!=null&&`${b.qty} came`,b.disc!=null&&`${b.disc} % off MRP`,BOSS&&b.cost!=null&&`purchase ${inr(b.cost,2)}`].filter(Boolean).map(v=>esc(v)).join(' · ');
 return card('Stock blocks',`<small class="muted">Each vendor bill's pieces of this part. The oldest go out first.</small><div class="blist">${rows.map(b=>`<div class="brow${b.left>0?'':' fdone'}"><span class="cell2"><b>${esc(b.vendor)}</b><small>${sub(b)}</small></span><span class="tags">${b.key===x.next?pill('Next out','yel'):''}${pill(`${b.left} left`,b.left>0?'green':'gray')}</span></div>`).join('')}</div>`,BOSS?`<button class="btn sm" data-act="phist" data-id="${p.id}">${ic('clock')} Full history</button>`:'','oldest out first');}
function partsView(d,title){d=d||{rows:[],total:0,page:1,pages:1};
 const brands=S.lists.brands.filter(b=>b.store===UI.store);
 const sel=UI.sel.size;
 return `${topbar(title,`${d.total.toLocaleString('en-IN')} parts · ${esc(STORES()[UI.store])}`,storeSeg())}${liveBar(UI.store)}
 <section class="card"><form class="row" data-form="pfilter" style="flex-wrap:wrap"><input class="inp" id="pq" value="${esc(UI.q)}" placeholder="Name, part no., model, brand, rack, barcode" style="flex:1;min-width:220px">
 <select class="sel" id="pb"><option value="">All brands</option>${brands.map(b=>`<option ${b.brand===UI.brand?'selected':''}>${esc(b.brand)}</option>`).join('')}</select>
 <select class="sel" id="ps">${[['name','Name A-Z'],['pno','Part no.'],['stock','Most stock'],['low','Lowest vs alert'],['rack','Rack'],['mrp','Highest MRP'],['new','Newest']].map(([k,l])=>`<option value="${k}" ${UI.sort===k?'selected':''}>${l}</option>`).join('')}</select>
 <button class="btn pri">${ic('search')} Search</button>${NEWROLE?'':exportBtn('parts',{store:UI.store,q:UI.q,f:UI.f,brand:UI.brand})}</form>
 ${title==='Parts list'&&routeOk('newstock')?(n=>`<button class="nsbar ${n?'blink':''}" data-go="newstock">${ic('box')} Uploaded bills <b>${n}</b><small>${n?'bills waiting for the Supervisor':'nothing waiting'}</small></button>`)((S.flow||{badges:{}}).badges.newStock||0):''}
 <div class="chips">${FILTERS.map(([k,l])=>`<button class="chip ${UI.f===k?'on':''}" data-act="pf" data-f="${k}">${l}</button>`).join('')}</div>
 ${sel?`<div class="demo between"><b>${sel} picked</b><span class="row"><button class="btn" data-act="stickers">${ic('printer')} Print stickers</button>${BOSS&&!lockedS(UI.store)?`<button class="btn" data-act="bulk">${ic('sliders')} Change together</button>`:''}<button class="btn" data-act="sel-none">Clear</button></span></div>`:''}
 ${table(['<input type="checkbox" data-act="sel-all" aria-label="Pick all on this page">','Part','Rack','Stock','Alert','MRP','Customer / Mech / Whole',...(COST?['Cost']:[]),'Photo',...(FED()?['']:[])],d.rows.map(p=>`<tr class="click" data-act="part" data-id="${p.id}"${FED()?` data-mle="${UI.store}" title="Double-click to edit"`:''}><td data-stop><input type="checkbox" data-act="sel" data-id="${p.id}" ${UI.sel.has(p.id)?'checked':''} aria-label="Pick ${esc(p.name)}"></td><td>${partCell(p)}${blkChips(p.bl)}</td><td class="mono">${esc(p.rack||'—')}</td><td>${stockPill(p)}</td><td class="num">${p.alert||'—'}</td><td class="num"><b>${inr(p.mrp,p.mrp%1?2:0)}</b></td><td class="num"><small>${inr(p.prices.user)} / ${inr(p.prices.mech)} / ${inr(p.prices.whole)}</small></td>${COST?`<td class="num">${inr(p.cost)}</td>`:''}<td>${p.photos.length?`<img src="${esc(p.photos[0].url)}" alt="" loading="lazy" style="width:40px;height:40px;object-fit:cover;border-radius:8px">`:p.photoCount?pill(`${p.photoCount} old`,'gray'):pill('None','orange')}</td>${FED()?`<td data-stop><button type="button" class="btn sm" data-act="${UI.store==='ML'?'ml-edit':'bs-edit'}" data-id="${p.id}">${ic('pencil')} Edit</button></td>`:''}</tr>`),'No part matches. Check the spelling or clear the filter.')}
 <div class="between"><span class="muted">Page ${d.page} of ${d.pages}</span><span class="row"><button class="btn" data-act="pg" data-p="${d.page-1}" ${d.page<=1?'disabled':''}>${ic('back')} Back</button><button class="btn" data-act="pg" data-p="${d.page+1}" ${d.page>=d.pages?'disabled':''}>Next ${ic('chev')}</button></span></div></section>`;}

// one part
ROUTES.part={data:()=>api('GET',`/parts/${UI.param}`),view:d=>{if(!d)return `${topbar('Part','Not found')}<div class="empty">This part was not found.</div>`;const p=d.part;
 const LK=lockedS(p.store),ED=!LK;
 // The Moto Lab bills at its own selling price (net cost price in its billing), not at MRP less a discount
 const pr=p.store==='ML'&&p.sell>0?[['Moto Lab bill price',null,p.sell]]:[['Customer',p.dUser,p.prices.user],['Mechanic',p.dMech,p.prices.mech],['Wholesaler / dealer',p.dWhole,p.prices.whole]];
 return `${topbar(esc(p.name),`<span class="mono">${esc(p.pno)}</span> · ${esc(STORES()[p.store])}${p.model?' · '+esc(p.model):''}${p.active?'':' · '+pill('Removed','red')}`,`<button class="btn" data-go="parts">${ic('back')} Parts</button>`)}${liveBar(p.store)}
 <div class="grid g2"><section class="card"><div class="card-h"><h2>Details</h2><div class="row">${STAFF&&ED?`<button class="btn" data-act="edit-part">${ic('doc')} Edit</button>`:''}${LK&&p.store==='ML'&&MLROLE?`<button class="btn pri" data-act="ml-edit" data-id="${p.id}">${ic('pencil')} Edit product</button>`:''}${LK&&p.active&&BSED(p.store)?`<button class="btn pri" data-act="bs-edit" data-id="${p.id}">${ic('pencil')} Edit part</button>`:''}<span class="stkgo"><input class="inp" type="number" id="stkn" min="1" max="99" value="1" inputmode="numeric" aria-label="How many stickers" title="How many stickers"><button class="btn" data-act="stk-now" data-id="${p.id}">${ic('printer')} Print sticker</button><button class="btn" data-act="stickers-one" data-id="${p.id}" aria-label="Sticker size and preview" title="Sticker size and preview">${ic('sliders')}</button></span></div></div>
 ${grid(150,[['Brand',p.brand],['Model',p.model],['Rack',p.rack],['HSN',p.hsn],['GST',p.gst+' %'+(p.gstIncl?' (in MRP)':' (on top)')],['Batch',p.batch],['Barcode',p.bar||p.pno],[p.store==='ML'?'Category / size':'Description',p.store==='ML'?[p.cat,p.size].filter(Boolean).join(' · '):p.descr],...(p.wty?[['Warranty',p.wty+' months']]:[]),['Added',`${p.addedBy} · ${dmy(p.addedAt)}`],['Last sale',dmy(p.lastSale)]].map(([l,v])=>`<div class="cell2"><small>${l}</small><b>${esc(v||'—')}</b></div>`).join(''))}
 <div class="kpis">${kpi(`In stock${STKED(p)?` <button type="button" class="btn sm" data-act="stk-edit" aria-label="Change the stock" style="margin-left:6px;vertical-align:middle">${ic('pencil')} Edit</button>`:''}`,p.stock,p.alert?`Alert at ${p.alert}`:'No alert set')}${kpi(`MRP${MRPED(p)?` <button type="button" class="btn sm" data-act="mrp-edit" aria-label="Change the MRP" style="margin-left:6px;vertical-align:middle">${ic('pencil')} Edit</button>`:''}`,inr(p.mrp,2),COST?`Cost ${inr(p.cost,2)}${p.mrp>0?` · margin ${Math.round((1-p.cost/p.mrp)*100)} %`:''}`:'')}${kpi('Sold in 90 days',d.sales.qty90,`${d.sales.bills90} bills`)}</div>
 ${table(['Price for','Discount','Price'],pr.map(([l,dd,v])=>`<tr><td>${l}</td><td class="num">${dd==null?'—':dd+' %'}</td><td class="num"><b>${inr(v,2)}</b></td></tr>`))}
 <div class="row" style="flex-wrap:wrap">${BOSS&&ED?`<button class="btn" data-act="reduce">${ic('undo')} Cut stock</button>`:''}${STAFF&&ED?`<button class="btn" data-act="return-in">${ic('undo')} Customer return</button>`:''}${STAFF?`<button class="btn" data-act="order-add" data-id="${p.id}">${ic('cart')} Add to order sheet</button>`:''}${BOSS&&ED?`<button class="btn" data-act="vreturn">${ic('truck')} Back to vendor</button>`:''}${BOSS&&ED&&p.active?`<button class="btn" data-act="part-off">${ic('x')} Remove from list</button>`:''}${BOSS&&ED&&!p.active?`<button class="btn" data-act="part-on">${ic('check')} Back in the list</button>`:''}</div>
 ${d.same.length?`<div class="demo">Same part number also on: ${d.same.map(x=>`<button class="link" data-act="part" data-id="${x.id}">${esc(x.name)} (${esc(x.model||STORES()[x.store])}, stock ${x.stock})</button>`).join(', ')}${BOSS&&ED?` · <button class="link" data-act="join" data-ids="${d.same.filter(x=>x.store===p.store).map(x=>x.id).join(',')}">Join them into this row</button>`:''}</div>`:''}</section>
 <div class="grid">${card('Photos',`<div class="row" style="flex-wrap:wrap;gap:10px">${p.photos.map(ph=>`<span style="position:relative"><a href="${esc(ph.url)}" target="_blank" rel="noopener"><img src="${esc(ph.url)}" alt="${esc(p.name)}" style="width:120px;height:120px;object-fit:cover;border-radius:12px;border:1px solid var(--line)"></a>${STAFF?`<button class="btn sm" data-act="photo-del" data-pid="${ph.id}" style="position:absolute;top:4px;right:4px" aria-label="Remove photo">${ic('x')}</button>`:''}${ph.web===1?`<span style="display:flex;flex-direction:column;gap:4px;margin-top:4px">${pill('Internet photo · check','yel')}${STAFF?`<span class="row" style="gap:4px"><button class="btn sm pri" data-act="wp-ok" data-pid="${ph.id}">${ic('check')} Right</button><button class="btn sm" data-act="wp-bad" data-id="${p.id}" data-pid="${ph.id}">${ic('x')} Wrong</button></span>`:''}</span>`:ph.web===2?`<small class="muted" style="display:block">Internet photo</small>`:''}</span>`).join('')||`<div class="empty" style="width:100%">${p.photoCount?'Old photos are not shown here yet.':'No photo yet'}</div>`}</div>
 ${STAFF&&p.photoCount<6?`<label class="btn pri" style="align-self:flex-start">${ic('camera')} Add photo<input type="file" accept="image/jpeg,image/png,image/webp" capture="environment" data-act="photo" multiple hidden></label><small class="muted">Saved as taken, full quality. Up to 6 photos.</small>`:''}`)}
 ${card('Open orders',`<div class="list">${d.orders.map(o=>`<div class="between"><span>${esc(dmy(o.day))} · ${esc(o.vendor||'—')}</span>${pill(`${o.got}/${o.qty}`,'orange')}</div>`).join('')||'<div class="empty">Not on the order sheet</div>'}</div>`)}
 ${COST?card('Last buys',table(['Bill','Vendor','Qty','Rate','MRP'],d.buys.map(b=>`<tr><td><span class="cell2"><b class="mono">${esc(b.no)}</b><small>${esc(b.inv_no)} · ${esc(dmy(b.inv_date))}</small></span></td><td>${esc(b.vendor)}</td><td class="num">${b.qty}</td><td class="num">${inr(b.rate,2)}</td><td class="num">${inr(b.mrp)}</td></tr>`),'No vendor bill yet')):''}</div></div>
 ${blocksCard(d.blocks,p)}
 ${(d.writes||[]).length?card('Stock and MRP changes',table(['When','What','Before','After','By'],d.writes.map(w=>`<tr><td class="mono" style="white-space:nowrap">${esc(dmy(w.at))}</td><td>${esc(w.what)}${w.bill?` <small class="muted">bill ${esc(w.bill)}</small>`:''}</td><td class="num">${esc(w.old)}</td><td><b>${esc(w.new)}</b></td><td>${esc(w.who)}</td></tr>`)),'','last 20'):''}
 ${card('Stock moves',table(['When','Move','Qty','Before → after','Ref','From','By','Note'],d.moves.map(m=>`<tr><td class="mono" style="white-space:nowrap">${esc(dmy(m.at))}</td><td>${whyPill(m.why)}</td><td class="num"><b>${m.qty>0?'+':''}${m.qty}</b></td><td class="num">${m.before} → ${m.after}</td><td class="mono">${esc(m.ref)}</td><td>${esc(m.src)}</td><td>${esc(m.who)}</td><td><small>${esc(m.note)}</small></td></tr>`),'No moves yet'),'','last 100')}
 ${card('Last sales',table(['Bill','Day','Qty','Rate','From'],d.sales.last.map(s=>`<tr><td class="mono">${esc(s.bill)}</td><td>${esc(dmy(s.day))}</td><td class="num">${s.qty}</td><td class="num">${inr(s.rate,2)}</td><td>${esc(s.src)}</td></tr>`),'No sale seen yet'))}`;}};

// add / edit part form (same for both)
function partForm(p,isNew){p=p||{store:lockedS(UI.store)?(freeStores()[0]||UI.store):UI.store,gst:18,gstIncl:true,dUser:0,dMech:0,dWhole:0,alert:1};const ml=p.store==='ML';
 return `${grid(200,[
  isNew?field('fstore','Store',p.store,{type:'select',opts:Object.entries(STORES()).filter(([k])=>!lockedS(k))}):'',
  field('fpno','Part number / SKU *',p.pno,{ph:'e.g. 15400-KWN-901'}),field('fname','Part name *',p.name,{ph:'e.g. Oil filter element'}),
  field('fbrand','Brand',p.brand,{list:'dlbrand'}),field('fmodel',ml?'Fits':'Model(s)',p.model,{ph:'Activa / Shine'}),
  ml?field('fcat','Category',p.cat,{type:'select',opts:S.lists.mlCats}):field('fdescr','Description',p.descr),ml?field('fsize','Size',p.size,{ph:'S, M, L …'}):'',
  field('fmrp','MRP (₹) *',p.mrp,{num:1}),COST?field('fcost','Cost price (₹)',p.cost,{num:1}):'',
  field('fgst','GST %',p.gst,{type:'select',opts:S.lists.gst.map(g=>[g,g+' %'])}),field('fincl','MRP includes GST',p.gstIncl,{type:'check',text:'Yes'}),field('fhsn','HSN code',p.hsn,{num:1}),
  field('fdu','Customer discount %',p.dUser,{num:1}),field('fdm','Mechanic discount %',p.dMech,{num:1}),field('fdw','Wholesaler discount %',p.dWhole,{num:1}),
  isNew?field('fstock','Opening stock',p.stock||0,{num:1}):'',field('falert','Low-stock alert at',p.alert,{num:1}),field('frack','Rack',p.rack,{list:'dlrack'}),
  field('fbatch','Batch no.',p.batch),field('fbar','Barcode (if not the part no.)',p.bar),field('fwty','Warranty (months)',p.wty||0,{num:1}),
  ].join(''))}
 <datalist id="dlbrand">${[...new Set(S.lists.brands.map(b=>b.brand))].map(b=>`<option value="${esc(b)}">`).join('')}</datalist><datalist id="dlrack">${[...new Set(S.lists.racks.map(b=>b.rack))].map(b=>`<option value="${esc(b)}">`).join('')}</datalist>
 ${OV&&OV.sameId?`<div class="demo">${field('fsame','',false,{type:'check',text:'Same number, different part (for example a different model). Add it anyway.'})} <button type="button" class="link" data-act="part" data-id="${OV.sameId}">Open the part already there</button></div>`:''}`;}
function partBody(isNew){const b={pno:val('fpno'),name:val('fname'),brand:val('fbrand'),model:val('fmodel'),mrp:num(val('fmrp')),gst:num(val('fgst')),gstIncl:val('fincl'),hsn:val('fhsn'),
 dUser:num(val('fdu')),dMech:num(val('fdm')),dWhole:num(val('fdw')),alert:num(val('falert')),rack:val('frack'),batch:val('fbatch'),bar:val('fbar'),wty:num(val('fwty'))};
 if(document.getElementById('fdescr'))b.descr=val('fdescr');if(document.getElementById('fcat'))b.cat=val('fcat');if(document.getElementById('fsize'))b.size=val('fsize');
 if(COST&&document.getElementById('fcost'))b.cost=num(val('fcost'));if(isNew){b.store=val('fstore');b.stock=num(val('fstock'));}if(val('fsame'))b.sameNoOk=true;return b;}
ROUTES.add={view:()=>`${topbar('Add part','A new part number in the list. Stock that comes on a vendor bill goes through Stock in.')}<section class="card"><form data-form="add" novalidate class="grid">${partForm(null,true)}<div class="row"><button class="btn pri" style="padding:12px 18px">${ic('plus')} Add part</button><span class="muted">Then add 1 to 6 photos on the part page.</span></div></form></section>
 ${BOSS?card('Many parts from a sheet',`<p class="muted" style="margin:0">CSV with a heading row: <span class="mono">serial_no, name, brand, model, gross_selling_price (or mrp), net_cost_price, tax_rate, hsn, stock, stock_alert_on, rack, discount_to_user, discount_to_mechanic, discount_to_wholeseller</span>. The old parts sheet and this portal's own CSV both work. New part numbers are added with their stock; known numbers only get their details changed.</p>
 <div class="row" style="flex-wrap:wrap"><label class="btn">${ic('upload')} Pick CSV file<input type="file" accept=".csv,text/csv" data-act="csvfile" hidden></label><span class="muted" id="csvname">${OV&&OV.csvName?esc(OV.csvName):'No file picked'}</span><button class="btn" data-act="csv-check" ${UI.csv?'':'disabled'}>Check first</button><button class="btn pri" data-act="csv-load" ${UI.csvOk?'':'disabled'}>Load it</button></div>
 ${UI.csvOut?`<div class="demo"><b>${esc(UI.csvOut.msg)}</b>${UI.csvOut.errors.length?`<br>${UI.csvOut.errors.slice(0,20).map(esc).join('<br>')}`:''}${UI.csvOut.stockSkipped.length?`<br><b>Stock not changed from the sheet (use Stock in or a rack check):</b> ${UI.csvOut.stockSkipped.slice(0,10).map(x=>`${esc(x.pno)} now ${x.now}, sheet ${x.sheet}`).join('; ')}`:''}</div>`:''}`):''}`};

// stock in from a vendor bill
const SI={vendor:'',invNo:'',invDate:'',store:ONLY||'BS',lines:[],amount:'',notes:'',dup:false};
ROUTES.stockin={view:()=>{if(lockedS(SI.store))SI.store=freeStores()[0]||SI.store;const vs=S.lists.vendors.filter(v=>v.active);const tot=SI.lines.reduce((s,l)=>s+num(l.qty)*num(l.rate)*(1+num(l.gst)/100),0);
 return `${topbar('Stock in','Type the vendor bill line by line. Stock goes up, the bill goes into vendor dues.')}
 <section class="card"><div class="grid" style="grid-template-columns:repeat(auto-fit,minmax(180px,1fr))">
 <label class="field">Vendor *<select class="sel" id="sv" data-act="si-f" data-k="vendor"><option value="">Pick vendor</option>${vs.map(v=>`<option value="${v.id}" ${String(v.id)===String(SI.vendor)?'selected':''}>${esc(v.name)}</option>`).join('')}</select></label>
 ${field('sinv','Vendor bill no. *',SI.invNo)}${field('sdate','Bill date *',SI.invDate||S.clock.today,{type:'date'})}
 <label class="field">Store<select class="sel" id="sstore">${Object.entries(STORES()).filter(([k])=>!lockedS(k)).map(([k,l])=>`<option value="${k}" ${SI.store===k?'selected':''}>${esc(l)}</option>`).join('')}</select></label></div>
 <div class="row" style="flex-wrap:wrap"><button class="btn" data-act="si-add">${ic('search')} Add a part from the list</button><button class="btn" data-act="si-new">${ic('plus')} New part on this bill</button><button class="btn" data-act="vendor-new">${ic('users')} New vendor</button></div>
 ${table(['Part','Qty','Rate (₹, before GST)','GST %','MRP on box','Line total',''],SI.lines.map((l,i)=>`<tr><td>${l.part?partCell(l.p):`<div class="cell2"><b>${esc(l.new.name)}</b><small>New · <span class="mono">${esc(l.new.pno)}</span></small></div>`}</td>
  <td><input class="inp" style="width:70px" inputmode="numeric" id="slqty${i}" data-act="si-l" data-i="${i}" data-k="qty" value="${esc(l.qty)}" aria-label="Quantity"></td><td><input class="inp" style="width:110px" inputmode="decimal" id="slrate${i}" data-act="si-l" data-i="${i}" data-k="rate" value="${esc(l.rate)}" aria-label="Rate"></td>
  <td><select class="sel" id="slgst${i}" data-act="si-l" data-i="${i}" data-k="gst" aria-label="GST">${S.lists.gst.map(g=>`<option ${num(l.gst)===g?'selected':''} value="${g}">${g}</option>`).join('')}</select></td>
  <td><input class="inp" style="width:100px" inputmode="decimal" id="slmrp${i}" data-act="si-l" data-i="${i}" data-k="mrp" value="${esc(l.mrp)}" aria-label="MRP"></td><td class="num"><b>${inr(num(l.qty)*num(l.rate)*(1+num(l.gst)/100),2)}</b></td><td><button class="btn sm" data-act="si-del" data-i="${i}" aria-label="Remove line">${ic('x')}</button></td></tr>`),'Add the parts of the bill')}
 <div class="grid" style="grid-template-columns:repeat(auto-fit,minmax(180px,1fr))">${field('samt','Bill total as printed (₹)',SI.amount,{num:1,ph:inr(Math.round(tot))})}${field('snotes','Note',SI.notes)}${SI.dup?field('sdup','',true,{type:'check',text:'Enter again (it really is a second bill)'}):''}</div>
 <div class="between"><span class="muted">Lines add up to <b>${inr(tot,2)}</b>${COST?'':' · cost prices are kept by the manager'}</span><button class="btn pri" data-act="si-save" style="padding:12px 18px" ${SI.lines.length?'':'disabled'}>${ic('check')} Save and add to stock</button></div></section>`;}};

// low stock & reorder
ROUTES.reorder={data:()=>api('GET',`/reorder?${qs({store:UI.store})}`),view:d=>{const rows=(d||{}).rows||[],tot=(d||{}).total||rows.length;
 return `${topbar('Low stock & reorder','Parts at or below their alert level, the most sold first. Suggested quantity = about a month of sale.',storeSeg())}
 ${card(tot>rows.length?`${tot.toLocaleString('en-IN')} parts to order <small class="muted">(the ${rows.length} most sold here, all of them in the CSV)</small>`:`${rows.length} parts to order`,table(['Part','Rack','Stock','Alert','Sold 90 days','On order','Suggest',''],rows.map(p=>`<tr><td><button class="jcl" data-act="part" data-id="${p.id}">${partCell(p)}</button></td><td class="mono">${esc(p.rack||'—')}</td><td>${stockPill(p)}</td><td class="num">${p.alert}</td><td class="num">${p.sold90}</td><td class="num">${p.onOrder||'—'}</td><td>${pill(`${p.suggest} · ${p.level}`,p.level==='Order now'?'red':'orange')}</td><td>${STAFF&&!p.onOrder?`<button class="btn sm" data-act="order-add" data-id="${p.id}" data-q="${p.suggest}">${ic('cart')} Order</button>`:''}</td></tr>`),'Nothing is low. Good.'),exportBtn('reorder',{store:UI.store}))}`;}};

// daily order sheet
ROUTES.orders={data:()=>api('GET',`/orders?${qs({day:UI.param||''})}`),view:d=>{d=d||{rows:[],late:[],day:S.clock.today};const open=d.rows.filter(o=>['pending','partial'].includes(o.status));
 return `${topbar('Daily order sheet',`${esc(dmy(d.day))} · ${open.length} waiting · rows not received move to the next day by themselves`,`<input class="inp" type="date" id="oday" value="${esc(d.day)}" data-act="oday" aria-label="Day">`)}
 ${d.late.length?card('Promised day passed',table(['Part','Vendor','Promised','Got'],d.late.map(o=>`<tr><td>${esc(o.name)} <small class="mono muted">${esc(o.pno)}</small></td><td>${esc(o.vendor)}</td><td>${pill(dmy(o.promise),'red')}</td><td class="num">${o.got}/${o.qty}</td></tr>`))):''}
 ${card('Orders',table(['Brand','Part','Qty','Got','Vendor','Promised','Status','By',''],d.rows.map(o=>`<tr><td>${esc(o.brand)}</td><td><div class="cell2"><b>${esc(o.name)}</b><small class="mono">${esc(o.pno)}${o.stock!=null?` · stock ${o.stock}`:''}</small></div></td><td class="num">${o.qty}</td><td class="num">${o.got}</td><td>${esc(o.vendor||'—')}</td><td>${esc(o.promise?dmy(o.promise):'—')}</td><td>${pill(o.status,{pending:'gray',partial:'orange',done:'green',cancelled:'red',carried:'violet'}[o.status])}</td><td>${esc(o.by)}</td>
 <td>${STAFF&&['pending','partial'].includes(o.status)?`<span class="row"><button class="btn sm" data-act="o-recv" data-id="${o.id}" data-left="${o.qty-o.got}">Received</button><button class="btn sm" data-act="o-edit" data-id="${o.id}">Edit</button><button class="btn sm" data-act="o-cancel" data-id="${o.id}" aria-label="Cancel">${ic('x')}</button></span>`:''}</td></tr>`),'No orders this day'),`${STAFF?`<button class="btn pri" data-act="order-free">${ic('plus')} Add a row</button>`:''}${exportBtn('orders',{day:d.day})}`)}`;}};

// rack checks
ROUTES.counts={data:()=>api('GET','/counts'),view:d=>{const rows=(d||{}).counts||[];
 return `${topbar('Rack checks','Count a rack; the difference goes into stock only when the manager applies it.')}
 ${card('Rack checks',table(['No.','Rack','Parts','Different','Value of difference','Counted by','Status'],rows.map(c=>`<tr class="click" data-go-count="${esc(c.no)}"><td class="mono"><b>${esc(c.no)}</b></td><td class="mono">${esc(c.rack||'—')}</td><td class="num">${c.n}</td><td class="num">${c.diff}</td><td class="num">${inr(c.value)}</td><td>${esc(c.by)}<br><small class="muted">${esc(dmy(c.at))}</small></td><td>${pill(c.status,{waiting:'orange',applied:'green',dropped:'gray'}[c.status])}</td></tr>`),'No rack check yet'),STAFF?`<button class="btn pri" data-act="count-new">${ic('scan')} Count a rack</button>`:'')}`;}};
ROUTES.count={data:()=>api('GET',`/counts/${encodeURIComponent(UI.param)}`),view:d=>{if(!d)return topbar('Rack check','Not found');const w=d.rows.some(r=>r.status==='waiting');
 const lk=d.rows.some(r=>lockedS(r.store)),dif=d.rows.filter(r=>r.status==='waiting'&&r.counted!==r.system).length;
 return `${topbar(`Rack check ${esc(d.no)}`,`${d.rows.length} parts · ${esc(d.rows[0].by)} · ${esc(dmy(d.rows[0].at))}`,`<button class="btn" data-go="counts">${ic('back')} Rack checks</button>`)}
 ${card('Counts',table(['Part','System had','Counted','Difference','Stock now','Status'],d.rows.map(r=>`<tr><td>${partCell(r)}</td><td class="num">${r.system}</td><td class="num"><b>${r.counted}</b></td><td class="num">${r.counted-r.system?pill((r.counted-r.system>0?'+':'')+(r.counted-r.system),r.counted<r.system?'red':'green'):'—'}</td><td class="num">${r.now}</td><td>${pill(r.status,{waiting:'orange',applied:'green',dropped:'gray'}[r.status])}</td></tr>`)),BOSS&&w?(lk&&dif?`<span class="muted">Correct the stock of these ${dif}, then press Drop. The count stays here as a record.</span><button class="btn" data-act="count-drop">Drop</button>`:`<button class="btn" data-act="count-drop">Drop</button><button class="btn pri" data-act="count-apply">${ic('check')} Apply to stock</button>`):'')}`;}};
const CNT={rack:'',lines:[]};
ROUTES.countnew={data:async()=>CNT.rack?api('GET',`/parts?${qs({store:UI.store,f:'',size:200,sort:'name',q:''})}&rack=${encodeURIComponent(CNT.rack)}`):null,view:d=>{const rows=d?d.rows:[];
 return `${topbar('Count a rack','Pick the rack, count each part on it and type what you see. Leave a part empty if you did not count it.',storeSeg())}
 <section class="card"><form class="row" data-form="cnt-rack" style="flex-wrap:wrap"><input class="inp" id="crack" list="dlr2" value="${esc(CNT.rack)}" placeholder="Rack, e.g. A2"><datalist id="dlr2">${S.lists.racks.filter(r=>r.store===UI.store).map(r=>`<option value="${esc(r.rack)}">${r.n} parts</option>`).join('')}</datalist><button class="btn">${ic('search')} Show parts</button></form>
 ${table(['Part','Counted'],rows.map(p=>`<tr><td>${partCell(p)}</td><td><input class="inp" style="width:90px" inputmode="numeric" data-cnt="${p.id}" aria-label="Count for ${esc(p.name)}"></td></tr>`),CNT.rack?'No part has this rack':'Type a rack')}
 ${rows.length?`<button class="btn pri" data-act="count-save" style="align-self:flex-start">${ic('check')} Save count</button>`:''}</section>`;}};

// data check
ROUTES.datacheck={data:()=>api('GET',`/data-check?${qs({store:UI.store})}`),view:d=>{if(!d)return topbar('Data check','');const c=d.counts;
 const sec=(t,rows,extra='')=>card(t,table(['Part','Stock','MRP',...(COST?['Cost']:[]),'GST','HSN'],rows.map(p=>`<tr class="click" data-act="part" data-id="${p.id}"><td>${partCell(p)}</td><td class="num">${p.stock}</td><td class="num">${inr(p.mrp)}</td>${COST?`<td class="num">${inr(p.cost)}</td>`:''}<td class="num">${p.gst}</td><td class="mono">${esc(p.hsn||'—')}</td></tr>`),'None'),extra);
 return `${topbar('Data check',lockedS(UI.store)?'Mistakes in the parts data. Fix them one by one: each leaves this list once it is fixed.':'Mistakes in the old parts data. Fix them here, one by one.',storeSeg())}
 <div class="kpis">${kpi('Same part no. twice',c.dups)}${kpi('Wrong GST in old site',c.gstFix)}${kpi('No MRP',c.noMrp)}${kpi('Stock below 0',c.neg)}${c.costOver!=null?kpi('Cost above MRP',c.costOver):''}${kpi('No HSN',c.noHsn)}${kpi('In stock, no rack',c.noRack)}</div>
 ${card('Same part number on more than one row',`<p class="muted" style="margin:0">Open the row to keep and press "Join them into this row": stock, photos, sales and bills move to it. Different parts that only share a number can stay.</p>${table(['Part no.','Rows','Total stock','Rows'],d.dups.map(x=>`<tr><td class="mono"><b>${esc(x.parts[0].pno)}</b></td><td class="num">${x.n}</td><td class="num">${x.stock}</td><td>${x.parts.map(p=>`<button class="link" data-act="part" data-id="${p.id}">${esc(p.name)}${p.model?' ('+esc(p.model)+')':''} · ${p.stock}</button>`).join('<br>')}</td></tr>`),'None')}`)}
 ${card('GST rate was wrong in the old site',`<p class="muted" style="margin:0">${lockedS(UI.store)?'These parts have a GST like 1039 % or 17 %, so their bills use 18 %. Check the vendor bill, set the right rate, then tick it off.':'These parts had a GST like 1039 % or 17 %. They were set to 18 %. Check the vendor bill, set the right rate on the part, then tick it off.'}</p>${table(['Part no.','Name','Old value',''],d.gstFix.map(x=>`<tr><td class="mono">${esc(x.pno)}</td><td>${esc(x.name)}</td><td>${pill(String(x.old)+' %','red')}</td><td>${BOSS?`<button class="btn sm" data-act="gst-done" data-pno="${esc(x.pno)}">Checked</button>`:''}</td></tr>`),'None')}`)}
 ${sec('No MRP',d.noMrp)}${sec('Stock below 0 (count these racks)',d.neg)}${COST?sec('Cost price above MRP',d.costOver):''}${sec('No HSN code',d.noHsn)}`;}};

// stock log
ROUTES.moves={data:()=>api('GET',`/moves?${qs({store:UI.store,q:UI.q2||'',why:UI.why||'',from:UI.from||'',to:UI.to||''})}`),view:d=>{const rows=(d||{}).moves||[];
 return `${topbar('Stock log','Every stock change, who did it and why. Nothing changes stock without a line here.',storeSeg())}
 <section class="card"><form class="row" data-form="mfilter" style="flex-wrap:wrap"><input class="inp" id="mq" value="${esc(UI.q2||'')}" placeholder="Part, part no. or ref" style="flex:1;min-width:200px"><select class="sel" id="mw"><option value="">All moves</option>${Object.entries(WHY).map(([k,[l]])=>`<option value="${k}" ${UI.why===k?'selected':''}>${l}</option>`).join('')}</select><input class="inp" type="date" id="mf" value="${esc(UI.from||'')}" aria-label="From"><input class="inp" type="date" id="mt" value="${esc(UI.to||'')}" aria-label="To"><button class="btn pri">${ic('filter')} Show</button>${exportBtn('moves',{store:UI.store,q:UI.q2,why:UI.why,from:UI.from,to:UI.to})}</form>
 ${table(['When','Part','Move','Qty','Before → after','Ref','From','By','Note'],rows.map(m=>`<tr class="click" data-act="part" data-id="${m.part}"><td class="mono" style="white-space:nowrap">${esc(dmy(m.at))}</td><td>${partCell(m)}</td><td>${whyPill(m.why)}</td><td class="num"><b>${m.qty>0?'+':''}${m.qty}</b></td><td class="num">${m.before} → ${m.after}</td><td class="mono">${esc(m.ref)}</td><td>${esc(m.src)}</td><td>${esc(m.who)}</td><td><small>${esc(m.note)}</small></td></tr>`),'No moves for this filter')}<small class="muted">Shows the latest 500. The CSV has up to 5,000.</small></section>`;}};

// vendors
ROUTES.vendors={data:()=>api('GET','/vendors'),view:d=>{const rows=(d||{}).vendors||[];
 // Sam 4 Dec 2026 (point 6): how many bills each vendor has and the last one; the cashier sees the vendors view only
 const bc=v=>`<td><div class="cell2"><b class="num">${v.bills||0}</b><small>${v.last?`last ${esc(dmy(v.last))}`:'no bill yet'}</small></div></td>`;
 return `${topbar('Vendors',CASH?`${rows.filter(v=>v.active).length} active · open a vendor to see its bills`:`${rows.filter(v=>v.active).length} active · dues ${inr(rows.reduce((s,v)=>s+(v.active?v.due:0),0))}`,(STAFF||PAYS)?`<button class="btn pri" data-act="vendor-new">${ic('plus')} New vendor</button>`:'')}
 ${card('All vendors',table(CASH?['Vendor','GSTIN','Credit days','Bills','']:['Vendor','GSTIN','Credit days','Bills','Pending bills','Late','Due',''],rows.map(v=>`<tr class="click" data-act="vendor" data-id="${v.id}"><td><div class="cell2"><b>${esc(v.name)}</b><small>${esc(v.phone||'')}${v.brands?' · '+esc(v.brands):''}${v.address?' · '+esc(v.address.slice(0,50)):''}</small></div></td><td class="mono">${esc(v.gstin||'—')}</td><td class="num">${v.days}</td>${bc(v)}${CASH?'':`<td class="num">${v.pending}</td><td>${v.late?pill(v.late+' late','red'):'—'}</td><td class="num"><b>${inr(v.due)}</b></td>`}<td>${v.active?'':pill('Off','gray')}${PAYS&&v.active&&!v.bankOk?pill('No bank details','orange'):''}</td></tr>`),'No vendor yet'))}`;}};
// Sam 4 Dec 2026 (point 6): every bill of the vendor, newest first: bill no., date, items, amount, where it is now, paid or not, its photo
const nowPill=b=>b.status==='CANCELLED'?pill('Cancelled','gray'):b.flow?stagePill(b.stage):b.posted?pill('In stock','green'):pill('Old bill','gray');
ROUTES.vendor={data:()=>api('GET',`/vendors/${UI.param}`),view:d=>{if(!d)return topbar('Vendor','Not found');const v=d.vendor;
 const rows=d.bills.map(b=>`<tr class="click" data-act="bill" data-id="${b.id}"><td><div class="cell2"><b class="mono">${esc(b.inv_no)}</b><small class="mono">${esc(b.no)}</small></div></td><td style="white-space:nowrap">${esc(dmy(b.inv_date))}</td><td class="num">${b.items}</td><td class="num">${inr(b.amount,2)}</td><td>${nowPill(b)}</td><td>${pill(payLbl(b),{PENDING:b.late?'red':'orange',CLEARED:'green',CANCELLED:'gray'}[b.status])}</td><td data-stop>${d.seesFiles&&b.files?bfBtn(b.id,b.files,false,1):'—'}</td></tr>`);
 return `${topbar(esc(v.name),`${esc(v.gstin||'No GSTIN')} · ${v.days} credit days${CASH?'':` · due ${inr(v.due)}${v.opening?` (opening ${inr(v.opening)})`:''}`}`,`<button class="btn" data-go="vendors">${ic('back')} Vendors</button>${STAFF||PAYS?`<button class="btn" data-act="vendor-edit">${ic('doc')} Edit</button>`:''}${OWNER?`<button class="btn" data-act="vendor-remove" data-id="${v.id}">${ic('x')} Remove vendor</button>`:''}`)}
 ${PAYS?card('Bank details for payment',v.bankOk?`<div class="grid g2e">${[['Account holder',v.acc_name],['Account number',v.acc_no],['IFSC',v.ifsc],['Bank',v.bank_name],['Branch',v.branch],['UPI',v.bank||'—']].map(([k,x])=>`<span class="cell2"><small class="muted">${k}</small><b class="${k==='Account number'||k==='IFSC'?'mono':''}">${esc(x)}</b></span>`).join('')}</div>`:`<div class="row">${pill('Bank details missing','orange')}<button class="btn sm" data-act="vendor-edit">Add bank details</button></div>`):''}
 ${card(`Bills · ${d.bills.length}`,table(['Bill','Date','Items','Amount','Now','Paid','Photo'],rows,'No bill from this vendor yet'),'','newest first')}
 ${d.payments||d.returns?`<div class="grid g2e">${d.payments?card('Payments',table(['Day','Bill','Amount','Mode','Ref','By'],d.payments.map(p=>`<tr><td>${esc(dmy(p.day))}</td><td class="mono">${esc(p.inv_no)}</td><td class="num"><b>${inr(p.amount,2)}</b></td><td>${esc(p.mode)}</td><td>${esc(p.ref)}</td><td>${esc(p.by)}</td></tr>`),'No payment yet')):''}
 ${d.returns?card('Goods sent back',table(['No.','Part','Qty','Why','Status',''],d.returns.map(r=>`<tr><td class="mono">${esc(r.no)}</td><td>${esc(r.name)}</td><td class="num">${r.qty}</td><td>${esc(r.why)}</td><td>${pill(r.status,r.status==='Sent'?'orange':'green')}</td><td>${BOSS&&r.status==='Sent'?`<button class="btn sm" data-act="vr-done" data-no="${esc(r.no)}" data-s="Replaced">Replaced</button> <button class="btn sm" data-act="vr-done" data-no="${esc(r.no)}" data-s="Credit received">Credit</button>`:''}</td></tr>`),'Nothing sent back')):''}</div>`:''}`;}};
const payLbl=b=>b.status==='CANCELLED'?'Cancelled':b.status==='CLEARED'?'Full paid':b.paid>0?'Partial paid':'Not paid';   // same words as Dues & payments
const billsTable=bills=>table(['No.','Vendor bill','Date','Due','Amount','Paid','Balance','Status'],bills.map(b=>`<tr class="click" data-act="bill" data-id="${b.id}"><td class="mono"><b>${esc(b.no)}</b></td><td><div class="cell2"><b>${esc(b.inv_no)}</b><small>${esc(b.vendor_name||'')}</small></div></td><td>${esc(dmy(b.inv_date))}</td><td>${b.late?pill(dmy(b.due),'red'):esc(dmy(b.due))}</td><td class="num">${inr(b.amount,2)}</td><td class="num">${inr(b.paid,2)}</td><td class="num"><b>${inr(b.balance,2)}</b></td><td>${pill(payLbl(b),{PENDING:b.late?'red':'orange',CLEARED:'green',CANCELLED:'gray'}[b.status])}</td></tr>`),'No bill');
ROUTES.bills={data:()=>api('GET',`/bills?${qs({status:UI.bst||'',late:UI.blate?1:'',q:UI.bq||''})}`),view:d=>{const rows=(d||{}).bills||[];
 return `${topbar('Vendor bills',`${rows.length} bills · balance ${inr(rows.filter(b=>b.status==='PENDING').reduce((s,b)=>s+b.balance,0))}`,STAFF&&routeOk('stockin')?`<button class="btn pri" data-go="stockin">${ic('truck')} Stock in</button>`:'')}
 <section class="card"><form class="row" data-form="bfilter" style="flex-wrap:wrap"><input class="inp" id="bq" value="${esc(UI.bq||'')}" placeholder="Vendor, bill no." style="flex:1;min-width:200px"><button class="btn">${ic('search')} Search</button>${exportBtn('bills',{status:UI.bst,q:UI.bq})}</form>
 <div class="chips">${[['','All'],['PENDING','To pay'],['late','Late'],['CLEARED','Cleared'],['CANCELLED','Cancelled']].map(([k,l])=>`<button class="chip ${(k==='late'?UI.blate:(!UI.blate&&(UI.bst||'')===k))?'on':''}" data-act="bf" data-f="${k}">${l}</button>`).join('')}</div>${billsTable(rows)}</section>`;}};
ROUTES.bill={data:()=>api('GET',`/bills/${UI.param}`),view:d=>{if(!d)return topbar('Vendor bill','Not found');const b=d.bill;
 return `${topbar(`${esc(b.no)} · ${esc(b.vendor_name)}`,`Bill ${esc(b.inv_no)} of ${esc(dmy(b.inv_date))} · due ${esc(dmy(b.due))} · entered by ${esc(b.by)}${b.posted?'':' · old bill (its stock was in the old site)'}`,`${d.files!=null?bfBtn(b.id,d.files,d.addFile):''}${CASH?`<button class="btn" data-act="vendor" data-id="${b.vendor}">${ic('back')} Vendor</button>`:`<button class="btn" data-go="bills">${ic('back')} Bills</button>`}`)}
 <div class="kpis">${kpi('Amount',inr(b.amount,2))}${kpi('Paid',inr(b.paid,2))}${kpi('Balance',inr(b.balance,2),b.late?'Late':'')}${kpi('Status',esc(payLbl(b)))}</div>
 ${card('Lines',table(['Part','HSN','GST','Qty','Rate','MRP','Total'],d.lines.map(l=>`<tr ${l.part?`class="click" data-act="part" data-id="${l.part}"`:''}><td><div class="cell2"><b>${esc(l.name)}</b><small class="mono">${esc(l.pno)}</small></div></td><td class="mono">${esc(l.hsn)}</td><td class="num">${l.gst} %</td><td class="num">${l.qty}</td><td class="num">${inr(l.rate,2)}</td><td class="num">${inr(l.mrp)}</td><td class="num"><b>${inr(l.amount,2)}</b></td></tr>`),'No lines'),`${PAYS&&b.status==='PENDING'?`<button class="btn pri" data-act="pay">${ic('wallet')} Pay</button>`:''}${BOSS&&b.status==='PENDING'&&!b.paid?`<button class="btn" data-act="bill-cancel">${ic('x')} Cancel bill</button>`:''}${OWNER&&!b.paid?`<button class="btn" data-act="bill-remove" data-id="${b.id}">${ic('x')} Remove</button>`:''}`)}
 ${CASH?'':card('Payments',table(['Day','Amount','Mode','Ref','By'],d.payments.map(p=>`<tr><td>${esc(dmy(p.day))}</td><td class="num"><b>${inr(p.amount,2)}</b></td><td>${esc(p.mode)}</td><td>${esc(p.ref)}</td><td>${esc(p.by)}</td></tr>`),'No payment yet'))}${b.notes?card('Note',`<p style="margin:0">${esc(b.notes)}</p>`):''}`;}};

// transfers
// Sam 19 Dec 2026, 6:36 PM IST ("जो पुराना डेटा था ... वो सारा डेटा नहीं लिया है ट्रांसफ़र का ... सानिया भी ट्रांसफ़र कर सकती है ... रिकॉर्ड
// सारे ट्रांसफ़र दिखना है ... जो लाइन आइटम्स है वो पूरा शो नहीं हो रहा है"): every transfer of the parts list, the old Stock Transfer page's
// too, the way that page showed them: one day (← → or a date) with every line in from Ranebennur and out to Ranebennur, the month's sums
// and its days, a search over all of them, and the sheet of a month or of all. It opens on the latest day that has transfers.
const trGet=()=>api('GET','/transfers?'+qs({day:UI.trd||'',month:UI.trm||'',q:UI.trq||''}));
const trShift=(day,n)=>{const d=new Date(day+'T00:00:00Z');d.setUTCDate(d.getUTCDate()+n);return d.toISOString().slice(0,10);};
const trMonth=m=>{const [y,mo]=String(m).split('-').map(Number);return `${['January','February','March','April','May','June','July','August','September','October','November','December'][mo-1]||''} ${y||''}`;};
const trSheet=(params,label)=>`<a class="btn" href="/api/export/transfers.csv?${qs(params)}" download>${ic('download')} ${label}</a>`;
const trKeep=()=>{if(OV&&OV.t==='transfer')OV.f={dir:val('tdir'),qty:val('tqty'),margin:val('tmargin'),day:val('tday'),note:val('tnote')};};
function trLines(rows,withDay){const open=routeOk('part');
 return table(['No.',...(withDay?['Day','Direction']:[]),'Part','Qty','MRP','Value','Margin','Stock','By','Note'],rows.map(t=>`<tr ${t.part&&open?`class="click" data-act="part" data-id="${t.part}"`:''}><td class="mono"><b>${esc(t.no)}</b>${t.at.length>10?`<br><small class="muted">${esc(t.at.slice(11))}</small>`:''}</td>${withDay?`<td>${esc(dmy(t.day))}</td><td>${pill(t.dir==='in'?'RNR → DVG':'DVG → RNR',t.dir==='in'?'teal':'violet')}</td>`:''}<td><div class="cell2"><b>${esc(t.name)}${t.isNew?' '+pill('New part','yel'):''}</b><small class="mono">${esc(t.pno||'—')}${t.hsn?' · HSN '+esc(t.hsn):''}</small></div></td><td class="num"><b>${t.qty}</b></td><td class="num">${inr(t.mrp)}</td><td class="num">${inr(t.mrp*t.qty)}</td><td class="num">${t.margin} %<br><small class="muted">${inr(t.profit,2)}</small></td><td class="num">${t.before} → ${t.after}</td><td>${esc(t.by)}</td><td><small>${esc(t.note)}</small></td></tr>`),withDay?'No transfer has this part':'None on this day');}
ROUTES.transfers={data:async()=>{let d=await trGet();
  if(!d)return {err:(LASTERR&&LASTERR.error)||'The transfers could not be read just now. Try again in a minute.'};
  // the first open, or another month picked: its latest day that has transfers
  if(!d.q&&!UI.trPick&&!d.rows.length){const to=(d.days[0]||{}).d||(UI.trm?'':d.total.last);if(to&&to!==d.day){UI.trd=to;UI.trm=to.slice(0,7);d=(await trGet())||d;}}
  UI.trd=d.day;UI.trm=d.month;return d;},
 view:d=>{d=d||{err:'The transfers could not be read just now.'};
  const can=!d.err&&d.can&&(d.live||!lockedS('BS'));const T=d.total||{n:0};
  const top=topbar('Transfers DVG ⇄ RNR',d.err?'Davanagere ⇄ Ranebennur':`${T.n.toLocaleString('en-IN')} transfers${T.first?` from ${dmy(T.first)} to ${dmy(T.last)}`:''}. Davanagere → Ranebennur takes stock out; Ranebennur → Davanagere adds it.`,can?`<button class="btn pri" data-act="tr-new">${ic('swap')} New transfer</button>`:'');
  if(d.err)return `${top}${liveBar('BS')}${card('Transfers',`<div class="empty">${esc(d.err)}</div>`)}`;
  const s=d.sums,today=S.clock.today,diff=s.in.q-s.out.q,sum=a=>[a.length,a.reduce((x,t)=>x+t.qty,0),a.reduce((x,t)=>x+t.mrp*t.qty,0)];
  const ins=d.rows.filter(t=>t.dir==='in'),outs=d.rows.filter(t=>t.dir==='out'),[ni,qi,vi]=sum(ins),[no,qo,vo]=sum(outs);
  const bar=`<div class="row" style="flex-wrap:wrap;gap:8px;margin-bottom:16px"><button class="btn" data-act="trday" data-n="-1">← Day before</button><input class="inp" type="date" id="trd" data-act="trd" value="${esc(d.day)}" max="${esc(today)}" style="width:auto" aria-label="Day"><button class="btn" data-act="trday" data-n="1" ${d.day>=today?'disabled':''}>Next day →</button>${d.day!==today?'<button class="btn" data-act="trday" data-n="0">Today</button>':''}
   <form class="search" data-form="trsearch" role="search" style="flex:1 1 240px;min-width:200px;cursor:text">${ic('search')}<input id="trq" value="${esc(d.q)}" placeholder="Search every transfer: part name or part no." autocomplete="off" style="border:0;background:none;outline:none;flex:1;min-width:0"><span class="kbd">Enter</span></form>${d.q?`<button class="btn" data-act="trclr">${ic('x')} Clear search</button>`:''}</div>`;
  const strip=d.days.length?`<div class="row" style="flex-wrap:wrap;gap:6px;margin-top:14px">${d.days.map(x=>`<button class="btn sm ${x.d===d.day&&!d.q?'pri':''}" data-act="trpick" data-d="${esc(x.d)}"><b>${esc(dmy(x.d).replace(/ \d{4}$/,''))}</b>&nbsp;<small>${[x.in?x.in+' in':'',x.out?x.out+' out':''].filter(Boolean).join(' · ')}</small></button>`).join('')}</div>`:`<div class="empty" style="margin-top:10px">No transfer in ${esc(trMonth(d.month))}</div>`;
  const month=card(esc(trMonth(d.month)),`<div class="kpis">${kpi('In · Ranebennur → Davanagere',`${s.in.q.toLocaleString('en-IN')} pcs`,`${plural(s.in.n,'line')} · ${inr(s.in.v)} at MRP`)}${kpi('Out · Davanagere → Ranebennur',`${s.out.q.toLocaleString('en-IN')} pcs`,`${plural(s.out.n,'line')} · ${inr(s.out.v)} at MRP`)}${kpi('Difference',`${diff>0?'+':''}${diff.toLocaleString('en-IN')} pcs`,`${inr(s.in.v-s.out.v)} at MRP`)}</div>${strip}`,`<input class="inp" type="month" id="trm" data-act="trm" value="${esc(d.month)}" max="${esc(today.slice(0,7))}" style="width:auto" aria-label="Month">${trSheet({month:d.month},'Month sheet')}`,'pick a day for its lines');
  const lines=d.q?card(`Search “${esc(d.q)}”`,trLines(d.rows,true),trSheet({},'All transfers sheet'),`${d.rows.length>=500?'500+ lines (the newest 500)':plural(d.rows.length,'line')}, newest first`)
   :card('In · Ranebennur → Davanagere',trLines(ins,false),'',`${esc(dmy(d.day))} · ${plural(ni,'line')} · ${qi} pcs · ${inr(vi)}`)+card('Out · Davanagere → Ranebennur',trLines(outs,false),trSheet({},'All transfers sheet'),`${esc(dmy(d.day))} · ${plural(no,'line')} · ${qo} pcs · ${inr(vo)}`);
  return `${top}${liveBar('BS')}${bar}${month}${lines}`;}};

// reports
ROUTES.reports={data:async()=>{const t=UI.tab||'brands';const p={brands:`/reports/brands?store=${UI.store}`,movers:`/reports/movers?${qs({store:UI.store,days:UI.days||30})}`,dead:`/parts?${qs({store:UI.store,f:'dead',sort:'mrp',size:200})}`,gst:`/reports/gst?store=${UI.store}`,dues:'/reports/dues'}[t];return {t,d:await api('GET',p)};},
 view:x=>{const t=x?x.t:'brands',d=(x&&x.d)||{};const tabs=[['brands','Stock by brand'],['movers','Fast movers'],['dead','Dead stock'],['gst','GST on stock'],...(PAYS?[['dues','Vendor dues by age']]:[])];
 let body='';
 if(t==='brands')body=table(['Brand','Parts','Pieces','Value at MRP',...(COST?['Value at cost']:[]),'Low'],(d.rows||[]).map(r=>`<tr><td><b>${esc(r.brand||'(no brand)')}</b></td><td class="num">${r.parts}</td><td class="num">${r.pcs}</td><td class="num">${inr(r.mrpv)}</td>${COST?`<td class="num">${inr(r.costv)}</td>`:''}<td class="num">${r.low||'—'}</td></tr>`));
 if(t==='movers')body=`<div class="chips">${[7,30,90,365].map(n=>`<button class="chip ${(UI.days||30)===n?'on':''}" data-act="days" data-n="${n}">${n} days</button>`).join('')}</div>`+table(['Part','Rack','Stock','Sold','Bills'],(d.rows||[]).map(r=>`<tr class="click" data-act="part" data-id="${r.id}"><td>${partCell(r)}</td><td class="mono">${esc(r.rack||'—')}</td><td class="num">${r.stock}</td><td class="num"><b>${r.qty}</b></td><td class="num">${r.bills}</td></tr>`));
 if(t==='dead')body=`<p class="muted" style="margin:0">In stock and no sale for 90 days (older than 90 days in the list). ${d.total||0} parts, value at MRP ${inr((d.rows||[]).reduce((s,p)=>s+p.stock*p.mrp,0))} for the top 200.</p>`+table(['Part','Rack','Stock','MRP','Last sale'],(d.rows||[]).map(p=>`<tr class="click" data-act="part" data-id="${p.id}"><td>${partCell(p)}</td><td class="mono">${esc(p.rack||'—')}</td><td class="num">${p.stock}</td><td class="num">${inr(p.mrp)}</td><td>${esc(dmy(p.lastSale))}</td></tr>`));
 if(t==='gst')body=table(['HSN','GST','Parts','Pieces','Taxable value','GST in it'],(d.rows||[]).map(r=>`<tr><td class="mono">${esc(r.hsn||'(none)')}</td><td class="num">${r.gst} %</td><td class="num">${r.parts}</td><td class="num">${r.pcs}</td><td class="num">${inr(r.taxable,2)}</td><td class="num">${inr(r.tax,2)}</td></tr>`));
 if(t==='dues')body=table(['Vendor','Opening','Not due yet','Late 1-30 days','Late 31-60','Late 60+'],(d.rows||[]).map(r=>`<tr class="click" data-act="vendor" data-id="${r.id}"><td><b>${esc(r.name)}</b></td><td class="num">${inr(r.opening)}</td><td class="num">${inr(r.notdue)}</td><td class="num">${inr(r.late30)}</td><td class="num">${inr(r.late60)}</td><td class="num"><b>${inr(r.late90)}</b></td></tr>`),'No dues');
 const csvKind={brands:'brands',dead:'parts',gst:'gst',movers:null,dues:null}[t];
 return `${topbar('Reports & sheets','Every list can be downloaded as CSV for Excel.',storeSeg())}
 <div class="subnav">${tabs.map(([k,l])=>`<button class="${t===k?'on':''}" data-act="tab" data-t="${k}">${l}</button>`).join('')}</div>${card(tabs.find(x=>x[0]===t)[1],body,csvKind?exportBtn(csvKind,csvKind==='parts'?{store:UI.store,f:'dead'}:{store:UI.store}):'')}
 ${card('Download sheets',`<div class="row" style="flex-wrap:wrap">${[['parts','Parts list'],['moves','Stock log'],['transfers','Transfers'],['bills','Vendor bills'],['orders','Order sheet today'],['reorder','Reorder list'],['gst','GST on stock'],['brands','Stock by brand']].map(([k,l])=>`<a class="btn" href="/api/export/${k}.csv?store=${UI.store}" download>${ic('download')} ${l}</a>`).join('')}</div>`)}`;}};

// settings
ROUTES.settings={data:async()=>({links:BOSS?await api('GET','/links'):null,acc:OWNER?await api('GET','/accounts'):null,audit:OWNER?await api('GET','/audit?limit=60'):null}),view:d=>{d=d||{};
 return `${topbar('Settings',`${esc(ME_U.name)} · ${esc(ME_U.roleLabel)}`)}
 <div class="grid g2e">${card('My PIN',`<form class="grid" data-form="pin" novalidate>${field('pold','Current PIN','',{type:'password',num:1})}${field('pnew','New 4-digit PIN','',{type:'password',num:1})}<button class="btn pri" style="align-self:flex-start">Change PIN</button></form>`)}
 ${card('Alerts on this device',`<p class="muted" style="margin:0">Low stock, rack checks, big stock cuts and vendor dues come on the bell. ${S.push?'Browser push can be switched on for this phone or computer.':'Browser push is off on this server (ONESIGNAL_APP_ID).'}</p>${S.push?`<button class="btn" data-act="push-on" style="align-self:flex-start">${ic('bell')} Get alerts on this device</button>`:''}`)}
 ${OWNER?card('Rules',`<form class="grid" data-form="settings" novalidate>${field('sgst','GST rates (%)',S.lists.gst.join(', '))}${field('sred','Stock cut above this value alerts the owner (₹)',S.settings.reduceAlert,{num:1})}${field('sphones','WhatsApp numbers for alerts and the 10 am summary',(S.settings.alertPhones||[]).join(', '),{ph:'98200 00111, 98450 00333'})}<button class="btn pri" style="align-self:flex-start">Save</button></form>`):''}
 ${d.links?card('Links to other portals',`<div class="list">${Object.entries(d.links.on).map(([k,on])=>{const l=d.links.last[k]||d.links.last[k+'Pull'];const w=(d.links.waiting.find(x=>x.target===k)||{}).n;return `<div class="between"><span class="cell2"><b>${esc({billingBS:'Bike Surgeon parts and stock',billingML:'The Moto Lab items and stock',accounts:'Accountant panel',admin:'Admin panel',desk:'Workshop desk (parts + stock)',motolab:'The Moto Lab (items)',whatsapp:'WhatsApp sender',push:'Browser push (OneSignal)'}[k]||k)}</b><small>${on?(l?`${l.ok?'OK':'Problem'} · ${esc(l.at)}${l.parts?` · ${Number(l.parts).toLocaleString('en-IN')} parts`:''}${l.error?' · '+esc(l.error):''}`:'Waiting for the first run'):'Off (no URL / key in .env)'}${w?` · ${w} waiting`:''}</small></span>${pill(on?'On':'Off',on?'green':'gray')}</div>`;}).join('')}</div>
 ${d.links.refused.length?`<b>Refused messages</b>${table(['When','To','Error',''],d.links.refused.map(r=>`<tr><td>${esc(r.created_at)}</td><td>${esc(r.target)} ${esc(r.path)}</td><td><small>${esc(r.last_error)}</small></td><td>${OWNER?`<button class="btn sm" data-act="retry" data-id="${r.id}">Send again</button>`:''}</td></tr>`))}`:''}`):''}</div>
 ${d.acc?card('Logins',table(['Name','Phone','Role','',''],d.acc.accounts.map(a=>`<tr><td><b>${esc(a.name)}</b></td><td class="mono">${esc(a.phone)}</td><td><select class="sel" data-act="acc-role" data-id="${a.id}" aria-label="Role">${Object.entries(d.acc.roles).map(([k,l])=>`<option value="${k}" ${a.role===k?'selected':''}>${esc(l)}</option>`).join('')}</select></td><td>${a.active?pill('On','green'):pill('Off','gray')}</td><td><span class="row"><button class="btn sm" data-act="acc-pin" data-id="${a.id}">New PIN</button>${a.id!==ME_U.id?`<button class="btn sm" data-act="acc-onoff" data-id="${a.id}" data-on="${a.active?0:1}">${a.active?'Switch off':'Switch on'}</button>`:''}</span></td></tr>`)),`<button class="btn pri" data-act="acc-new">${ic('plus')} New login</button>`):''}
 ${flowSettings()}
 ${d.audit?card('Change history',table(['When','Who','What','Detail'],d.audit.log.map(a=>`<tr><td class="mono" style="white-space:nowrap">${esc(a.at)}</td><td>${esc(a.who)}</td><td>${esc(a.action)}</td><td><small>${esc(a.detail)}</small></td></tr>`)),'','latest 60'):''}`;}};

// ---------------- Inventory 2.0 · Bike Pharma restock (server/flow.js)
// 1 accountant: vendors with bank details, dues, due-date changes with a reason, payment calendar · 2 billing (cashier): upload the vendor bill
// 3 supervisor: New stock, discount %, counters · 4 manager: selling price · 5 counter: shelf no. and into stock. Each person sees only their pages.
const FB=()=>S.flow||{badges:{},counters:{},brands:[]};
const R2=n=>Math.round((Number(n)||0)*100)/100;
const STAGE={nagaraj:['With supervisor','orange'],ganesh:['Waiting for price','blue'],counters:['At counters','violet'],done:['Inventory updated','green']};
const LST={pending:['Pending','orange'],assigned:['Assigned','blue'],priced:['Price updated','violet'],stocked:['Inventory updated','green']};
const PAYC={'Full paid':'green','Partial paid':'orange','Not paid':'red','Cancelled':'gray'};
const stagePill=s=>{const x=STAGE[s]||[s,'gray'];return pill(x[0],x[1]);};
const lstPill=s=>{const x=LST[s]||[s,'gray'];return pill(x[0],x[1]);};
const tatTag=t=>!t?'—':t.done?`<span class="tmr">${t.hours} h</span>`:`<span class="tmr ${t.late?'late':''}">${t.late?`${R2(-t.left)} h late`:`${t.left} h left`}</span>`;
const ctrOfB=b=>{const k=String(b||'').toUpperCase().replace(/[^A-Z]/g,'').replace(/^RE$/,'ROYALENFIELD');if(!k)return '';for(const [c,l] of Object.entries(FB().counters))if(l.some(x=>String(x).toUpperCase().replace(/[^A-Z]/g,'')===k))return c;return '';};
// Sam 19 Dec 6:36 PM IST: next to the counters, a Tyre, an Oil and a Battery section (picked by the HSN, changeable like a counter);
// its items go into the stock at the Manager's approval, no shelf step, and show on the Counters page
const SECS=()=>FB().sections||{TYRE:'Tyre section',OIL:'Oil section',BATTERY:'Battery section'};
const ctrName=c=>SECS()[c]||c||'';
const ctrLabel=c=>SECS()[c]||`${c} · ${(FB().counters[c]||[]).join(' + ')}`;
const secOpts=sel=>`<optgroup label="Sections">${Object.entries(SECS()).map(([k,v])=>`<option value="${k}" ${k===sel?'selected':''}>${esc(v)}</option>`).join('')}</optgroup>`;
const addDays=(day,n)=>{const d=new Date(day+'T00:00:00Z');d.setUTCDate(d.getUTCDate()+(Number(n)||0));return d.toISOString().slice(0,10);};
const FLOW_OK={upload:UPL,myup:UPL,dues:PAYS,paycal:PAYS,newstock:BOSS||SUP,fbill:true,pricing:BOSS,counter:BOSS||SUP||CTR||(CASH&&ADDINV.includes('BS')),tracker:BOSS,stockadd:BOSS||SUP||CTR,ctradd:BOSS||CTR||ADDINV.length>0,transfers:!NEWROLE||(CASH&&ADDINV.includes('BS'))};
const ONLY_NO=['transfers','counter','stockadd'];   // Sam 8 Dec 9:37 PM IST: The Moto Lab's manager: no DVG ⇄ RNR transfers, no counters
const routeOk=r=>ONLY&&ONLY_NO.includes(r)?false:(r==='add'||r==='stockin')&&LV().on&&!freeStores().length?false:r in FLOW_OK?!!FLOW_OK[r]:(!NEWROLE||r==='settings'||(LOOK&&(r==='parts'||r==='part'))||(SUP&&r==='add')||(CASH&&['vendors','vendor','bill'].includes(r)));
const HOME=CASH?'upload':SUP?'newstock':CTR?'counter':'dash';
const subnav=(items,on,act)=>`<div class="subnav" role="tablist">${items.map(([k,l,n,cls])=>`<button class="${on===k?'on':''}" data-act="${act}" data-t="${esc(k)}" role="tab">${esc(l)}${n!=null?`<span class="sb ${cls||''}">${n}</span>`:''}</button>`).join('')}</div>`;

// ---- 1 · accountant: dues and payments
ROUTES.dues={data:async()=>{const [d,h]=await Promise.all([api('GET',`/flow/dues?${qs({show:UI.dshow||'open',vendor:UI.dv||''})}`),api('GET',`/flow/due-history?${qs({vendor:UI.dv||''})}`)]);return {...(d||{bills:[],kpi:{}}),hist:(h||{}).rows||[]};},
 view:d=>{const k=d.kpi||{};
 return `${topbar('Dues & payments','Stage 1 · Accountant · every vendor bill, its due date and how much is paid')}
 <div class="kpis">${kpi('Total due',inr(k.due))}${kpi('Due in 7 days',inr(k.week))}${kpi('Late',inr(k.late),k.lateBills?`${k.lateBills} bill${k.lateBills>1?'s':''}`:'')}</div>
 ${card('Vendor bills',`<div class="between" style="flex-wrap:wrap;gap:10px">${subnav([['open','Not fully paid'],['paid','Full paid'],['all','All']],UI.dshow||'open','dshow')}
  <select class="sel" data-act="dv" aria-label="Vendor" style="max-width:260px"><option value="">All vendors</option>${S.lists.vendors.map(v=>`<option value="${v.id}" ${String(UI.dv)===String(v.id)?'selected':''}>${esc(v.name)}</option>`).join('')}</select></div>
  ${table(['Vendor','Bill','Bill date','Due date','Amount','Paid','Balance','Status',''],d.bills.map(b=>`<tr><td><div class="cell2"><b>${esc(b.vendor_name)}</b><small>${esc(b.vendor_days)} credit days</small></div></td>
   <td><div class="cell2"><b class="mono">${esc(b.inv_no)}</b><small class="mono">${esc(b.no)}</small></div></td><td>${esc(dmy(b.inv_date))}</td>
   <td><div class="cell2"><b class="${b.late?'latetag':''}">${esc(dmy(b.due))}</b><small>${b.late?'Late':''}${b.edits?`${b.late?' · ':''}changed ${b.edits}×`:''}</small></div></td>
   <td class="num">${inr(b.amount,2)}</td><td class="num">${inr(b.paid,2)}</td><td class="num"><b>${inr(b.balance,2)}</b></td><td>${pill(b.pay,PAYC[b.pay]||'gray')}</td>
   <td><span class="row" style="flex-wrap:nowrap">${b.status==='PENDING'?`<button class="btn sm pri" data-act="fpay" data-id="${b.id}">Pay</button><button class="btn sm" data-act="fdue" data-id="${b.id}">${ic('cal')} Due date</button>`:''}<button class="btn sm" data-act="bill" data-id="${b.id}" aria-label="Open">${ic('chev')}</button></span></td></tr>`),'No bills here')}`)}
 ${card('Due date changes',table(['When','Vendor · bill','Old → new','Reason','By'],d.hist.slice(0,40).map(h=>`<tr><td class="mono" style="white-space:nowrap">${esc(h.at)}</td><td>${esc(h.vendor_name)} · <span class="mono">${esc(h.inv_no)}</span></td><td style="white-space:nowrap">${esc(dmy(h.old))} → <b>${esc(dmy(h.new))}</b></td><td><small>${esc(h.why)}</small></td><td>${esc(h.by)}</td></tr>`),'No due date changed yet'),'','every change is kept')}`;}};

// ---- 1 · accountant: payment calendar
ROUTES.paycal={data:()=>api('GET',`/flow/calendar?${qs({month:UI.cm||''})}`),view:d=>{d=d||{month:S.clock.today.slice(0,7),bills:[],late:[],paid:[]};
 const [y,m]=d.month.split('-').map(Number),days=new Date(Date.UTC(y,m,0)).getUTCDate(),first=(new Date(Date.UTC(y,m-1,1)).getUTCDay()+6)%7;
 const MON=['January','February','March','April','May','June','July','August','September','October','November','December'];
 const mv=n=>{const t=new Date(Date.UTC(y,m-1+n,1));return t.toISOString().slice(0,7);};
 const dayOf=i=>`${d.month}-${String(i).padStart(2,'0')}`;
 const sel=UI.cday&&UI.cday.startsWith(d.month)?UI.cday:null;
 const cells=[...Array(first)].map(()=>'<div class="cal-c empty"></div>').concat([...Array(days)].map((_,i)=>{const day=dayOf(i+1);const due=d.bills.filter(b=>b.due===day),pd=d.paid.find(p=>p.day===day);
  return `<button class="cal-c ${day===S.clock.today?'today':''} ${sel===day?'on':''}" data-act="cday" data-d="${day}"><b>${i+1}</b>${due.length?`<span class="cal-i ${day<S.clock.today?'over':'due'}">${due.length} due · ${inr(due.reduce((s,b)=>s+b.balance,0))}</span>`:''}${pd?`<span class="cal-i paid">Paid ${inr(pd.amount)}</span>`:''}</button>`;}));
 const list=sel?d.bills.filter(b=>b.due===sel):d.bills;
 const rows=bs=>table(['Due','Vendor','Bill','Balance','Status',''],bs.map(b=>`<tr><td class="${b.late?'latetag':''}">${esc(dmy(b.due))}</td><td><b>${esc(b.vendor_name)}</b></td><td class="mono">${esc(b.inv_no)}</td><td class="num"><b>${inr(b.balance,2)}</b></td><td>${pill(b.pay,PAYC[b.pay]||'gray')}</td><td><span class="row" style="flex-wrap:nowrap"><button class="btn sm pri" data-act="fpay" data-id="${b.id}">Pay</button><button class="btn sm" data-act="fdue" data-id="${b.id}">${ic('cal')} Due date</button></span></td></tr>`),'Nothing due');
 UI.calRows=[...d.bills,...d.late];
 return `${topbar('Payment calendar',`${MON[m-1]} ${y} · due ${inr(d.bills.reduce((s,b)=>s+b.balance,0))} · paid ${inr(d.paid.reduce((s,p)=>s+p.amount,0))}`)}
 ${card(`${MON[m-1]} ${y}`,`<div class="cal"><div class="cal-h">${['Mon','Tue','Wed','Thu','Fri','Sat','Sun'].map(x=>`<span>${x}</span>`).join('')}</div><div class="cal-g">${cells.join('')}</div>
  <div class="row muted" style="font-size:12px;gap:14px"><span><span class="cal-i due">Due</span></span><span><span class="cal-i over">Due, date passed</span></span><span><span class="cal-i paid">Paid that day</span></span></div></div>`,
  `<button class="btn sm" data-act="cm" data-m="${mv(-1)}" aria-label="Last month">${ic('back')}</button><button class="btn sm" data-act="cm" data-m="">Today</button><button class="btn sm" data-act="cm" data-m="${mv(1)}" aria-label="Next month">${ic('chev')}</button>`)}
 ${card(sel?`Due on ${esc(dmy(sel))}`:`Due in ${MON[m-1]}`,rows(list),sel?'<button class="btn sm" data-act="cday" data-d="">Whole month</button>':'')}
 ${d.late.length?card('Late (due date passed)',rows(d.late),'',`${d.late.length} bills · ${inr(d.late.reduce((s,b)=>s+b.balance,0))}`):''}`;}};

// ---- 2 · cashier: upload the vendor bill
const FU={gstin:'',vname:'',vendor:'',invNo:'',invDate:'',amount:'',notes:'',lines:[],readId:null,readMsg:'',reading:false,dup:false,files:0,store:'',tax:'',pages:[],data:null};
const FU0={gstin:'',vname:'',vendor:'',invNo:'',invDate:'',amount:'',notes:'',lines:[],readId:null,readMsg:'',dup:false,files:0,tax:'',data:null};
function keepFu(){if(!document.getElementById('fuv'))return;FU.vendor=val('fuv');FU.invNo=val('funo');FU.invDate=val('fudate');FU.amount=val('fuamt');FU.notes=val('funote');FU.tax=val('fugst');if(document.getElementById('fustore'))FU.store=val('fustore');}
const fuTotal=()=>R2(FU.lines.reduce((s,l)=>s+num(l.qty)*num(l.rate)*(1+num(l.gst)/100),0));
const fuGst=()=>R2(FU.lines.reduce((s,l)=>s+num(l.qty)*num(l.rate)*num(l.gst)/100,0));
const fuStore=()=>{const st=FB().stores||[];return st.some(x=>x.id===FU.store)?FU.store:(st[0]||{}).id||'';};
// update 26: a cell the AI reader was not sure of, or one that does not add up, is red until Misba checks it
const FUL={pno:'Part no.',name:'Description',hsn:'HSN',qty:'Qty',rate:'Rate',mrp:'MRP',gst:'GST'};
function fuBad(l){const b={};for(const k of (l.unsure||[]))b[k]='not clear on the photo';
 const q=num(l.qty),r=num(l.rate),g=num(l.gst),m=num(l.mrp),a=num(l.amt);
 if(!(q>0)||!Number.isInteger(q))b.qty='whole pieces, above 0';
 if(!(r>0))b.rate=b.rate||'needed';
 if(!S.lists.gst.includes(g))b.gst='not a GST rate';
 // the bill's line amount is with GST on some bills and before GST (taxable value) on others (Sam 16 Dec 12:39 PM IST: a Honda
 // dealer's bill, 727.12 x 1 = 727.12, was red on every line): either one adds up
 {const tol=Math.max(1,a*0.01);if(a>0&&q>0&&r>0&&Math.abs(q*r*(1+g/100)-a)>tol&&Math.abs(q*r-a)>tol){b.rate=b.rate||`the bill says ${inr(a,2)} for this line`;b.qty=b.qty||'check with the rate';}}
 if(m>0&&r>0&&r*(1+g/100)>m+0.5)b.mrp=b.mrp||'the rate with GST is above it';
 return b;}
// Sam 4 Dec: cleaner page (Figma "Upload vendor bill (4 Dec)"): steps, bill pages, vendor strip, one items table, totals bar at the bottom
const lockMrp=l=>CASH&&(l.mrpFrom==='bill'||l.mrpFrom==='list');
// Sam 6 Nov: a box the cashier must fill is orange, with what to type (MRP not on the bill, no real item name)
// Sam 18 Dec 2026: a line with no part no. on the bill is sent as it is (the Manager types the number), so it needs its name and MRP too
const fuHas=l=>!!(String(l.pno||'').trim()||String(l.name||'').trim()||num(l.rate)>0);
const fuNeed=l=>{const k=x=>String(x||'').toUpperCase().replace(/[^A-Z0-9]/g,''),h=fuHas(l),nm=String(l.name||'').trim();return {name:h&&(!nm||(!!l.pno&&k(l.name)===k(l.pno))),mrp:h&&!(num(l.mrp)>0)&&!lockMrp(l)};};
const fuMark=i=>{const l=FU.lines[i];if(!l)return;const n=fuNeed(l);for(const k of ['name','mrp']){const el=document.getElementById(`fu-${i}-${k}`),w=document.getElementById(`fuw-${i}-${k}`);if(el&&k==='name')el.classList.toggle('need',n[k]);if(w)w.hidden=!n[k];}
 const r=document.getElementById(`fur-${i}`);if(r)r.hidden=l.mrpFrom!=='rate';};
// the bill pages show here while Misba checks the lines; after Send they stay with the bill, full quality (Sam 4 Dec, point 5)
const fuPages=()=>{for(const p of FU.pages||[])try{URL.revokeObjectURL(p.url);}catch(e){}FU.pages=[];};
const fuReset=()=>{fuPages();Object.assign(FU,FU0,{lines:[],pages:[]});};
ROUTES.upload={view:()=>{const v=S.lists.vendors.find(x=>String(x.id)===String(FU.vendor));const day=FU.invDate||S.clock.today;
 const live=!!fuStore(),fin=x=>inr(x,2);
 const badN=FU.lines.reduce((s,l)=>s+Object.keys(fuBad(l)).length,0),gl=fuGst(),gb=num(FU.tax),tot=fuTotal();
 const ready=!!(FU.lines.length&&!badN&&FU.vendor&&FU.invNo);
 const s1=FU.files||FU.lines.length?'done':'cur',s2=s1==='cur'?'todo':(ready?'done':'cur'),s3=ready?'cur':'todo';
 const step=(n,t,s)=>`<span class="fu-st ${s}"><i>${s==='done'?ic('check'):n}</i>${t}</span>`;
 const steps=`<div class="fu-steps">${step(1,'Read the bill',s1)}<b></b>${step(2,'Check the lines',s2)}<b></b>${step(3,'Send to Supervisor',s3)}</div>`;
 const H=(n,t,right='',more='')=>`<div class="card-h"><h2 class="fu-h"><span class="fu-n">${n}</span>${t}${more}</h2><div class="row">${right}</div></div>`;
 const pick=(txt,cls,cam)=>`<label class="btn ${cls}" style="cursor:pointer">${txt}<input type="file" accept="${cam?'image/*':'image/jpeg,image/png,image/webp,application/pdf'}" ${cam?'capture="environment"':'multiple'} data-act="fu-file" hidden></label>`;
 // 1 · bill photo or PDF
 const zone=FU.reading?`<div class="fu-zone"><span class="fu-up wait">${ic('upload')}</span><b>Reading the bill…</b><small class="muted">This takes a few seconds.</small></div>`
  :FU.files?`<div class="fu-ok">${ic('check')}<div><b>${FU.readId?'Bill read':'Bill photo kept'} · ${FU.files} page${FU.files>1?'s':''}</b><small>${FU.lines.length} line${FU.lines.length===1?'':'s'} found${badN?` · ${badN} cell${badN>1?'s':''} to check`:''}</small></div></div>
   <div class="fu-pages">${(FU.pages||[]).map((p,i)=>`<a class="fu-pg" href="${p.url}" target="_blank" rel="noopener" title="Open page ${i+1}">${p.img?`<img src="${p.url}" alt="">`:ic('doc')}<span>Page ${i+1}</span></a>`).join('')}<label class="fu-pg fu-more" style="cursor:pointer">${ic('upload')}<span>Read another bill</span><input type="file" accept="image/jpeg,image/png,image/webp,application/pdf" multiple data-act="fu-file" hidden></label></div>`
  :`<div class="fu-zone"><span class="fu-up">${ic('upload')}</span><b>Take a photo or pick the PDF</b><small class="muted">Up to 6 pages · JPG, PNG or PDF · 8 MB each</small><div class="row fu-picks">${pick(`${ic('cam')} Take a photo`,'fu-dark',1)}${pick('Pick files','',0)}</div></div>`;
 const c1=`${zone}<small class="fu-lock">${ic('lock')}<span>The photo or PDF stays with the bill, full quality: the Manager, the Supervisor, the accountant and the owner can open it. After reading, check every line: part no., description, qty, rate and GST can be changed. MRP from the bill cannot.</span></small>${FU.readMsg?`<b class="fu-warn">${esc(FU.readMsg)}</b>`:''}`;
 // 2 · vendor and bill
 const notIn=!FU.vendor&&FU.gstin&&!S.lists.vendors.some(x=>x.active&&x.gstin===FU.gstin);
 const ph4=p=>{const d=String(p||'').replace(/\D/g,'');return d.length>4?`•••••• ${d.slice(-4)}`:(p||'—');};
 const gm=v&&FU.gstin&&v.gstin?FU.gstin===v.gstin:null;
 const strip=v?`<div class="fu-strip"><span class="cell2"><small>GSTIN</small><b class="mono">${esc(v.gstin||'—')}</b></span><span class="cell2"><small>Phone</small><b class="mono">${esc(ph4(v.phone))}</b></span><span class="cell2"><small>Credit</small><b>${esc(v.days)} days</b></span><span class="cell2"><small>Due date</small><b>${esc(dmy(addDays(day,v.days)))}</b></span>${gm===true?`<span class="pill p-green">${ic('check')}Bill GSTIN matches</span>`:gm===false?`<span class="pill p-red">${ic('alert')}Bill GSTIN is different</span>`:''}</div>`
  :`<div class="fu-strip">${notIn?`<b class="fu-warn">${esc(FU.vname||'This vendor')} (GSTIN ${esc(FU.gstin)}) is not in Vendors yet. Add it with New vendor.</b>`:'<span class="muted">Pick the vendor to see the GSTIN, credit days and the due date.</span>'}</div>`;
 const c2=`<div class="fu-g2">${live?field('fustore','For *',fuStore(),{type:'select',opts:(FB().stores||[]).map(x=>[x.id,x.name])}):''}<div class="field"><span class="fu-lab"><label for="fuv">Vendor *</label><button type="button" class="fu-link" data-act="fu-vnew">${ic('plus')}New vendor</button></span><select class="sel" id="fuv"><option value="">Pick the vendor</option>${S.lists.vendors.filter(x=>x.active).map(x=>`<option value="${esc(x.id)}" ${String(x.id)===String(FU.vendor)?'selected':''}>${esc(x.name)}</option>`).join('')}</select></div></div>
  ${strip}${gm===false?`<b class="fu-warn">The bill's GSTIN ${esc(FU.gstin)} is not this vendor's GSTIN. Check the vendor.</b>`:''}
  <div class="fu-g4">${field('funo','Vendor bill no. *',FU.invNo)}${field('fudate','Bill date *',day,{type:'date'})}${field('fuamt','Bill total (₹)',FU.amount,{num:1,ph:String(Math.round(tot)||'')})}${field('fugst','Bill GST (₹)',FU.tax,{num:1,ph:String(Math.round(gl)||'')})}</div>
  ${field('funote','Note',FU.notes,{ph:'Anything the accountant should know'})}`;
 // 3 · items
 const th=`<div class="fu-tr fu-th"><span>#</span><span>Part no.</span><span>Description</span><span>Brand</span><span class="r">Qty</span><span class="r">Rate (₹)</span><span class="r">GST %</span><span class="r">${FU.lines.some(lockMrp)?ic('lock'):''}MRP (₹)</span><span class="r">Amount</span><span></span></div>`;
 const line=(l,i)=>{const nd=fuNeed(l),bd=fuBad(l),rd=k=>bd[k]?'bad':'',lk=lockMrp(l),amt=num(l.qty)*num(l.rate)*(1+num(l.gst)/100);
  const st=l.pno?(l.inList?`<span class="pill p-green">In list${l.stock!=null?` · ${esc(l.stock)} in stock`:''}</span>`:`<span class="pill p-yel" title="${live?'Added to the parts list when the manager approves':'Added to the parts list with stock 0'}">New part</span>`):fuHas(l)?'<span class="pill p-gray" title="No part no. on the bill: the Manager types it on Waiting for price">Manager adds part no.</span>':'';
  return `<div class="fu-tr"><span class="fu-i">${i+1}</span>
  <div class="fu-c"><span class="fl">Part no.</span><input class="inp mono ${rd('pno')}" value="${esc(l.pno)}" id="fu-${i}-pno" data-act="fu-l" data-i="${i}" data-k="pno" placeholder="Part no." aria-label="Part no.">${st}</div>
  <div class="fu-c"><span class="fl">Description</span><input class="inp ${nd.name?'need':''} ${rd('name')}" value="${esc(l.name)}" id="fu-${i}-name" data-act="fu-l" data-i="${i}" data-k="name" placeholder="Description" aria-label="Description"><small class="fneed" id="fuw-${i}-name" ${nd.name?'':'hidden'}>Type the item name, e.g. Exide battery XLTZ4A</small></div>
  <label class="fu-c"><span class="fl">Brand</span><input class="inp" list="dlbr" value="${esc(l.brand)}" id="fu-${i}-brand" data-act="fu-l" data-i="${i}" data-k="brand" aria-label="Brand"></label>
  <label class="fu-c"><span class="fl">Qty</span><input class="inp num r ${rd('qty')}" inputmode="numeric" value="${esc(l.qty)}" id="fu-${i}-qty" data-act="fu-l" data-i="${i}" data-k="qty" aria-label="Qty"></label>
  <label class="fu-c"><span class="fl">Rate (₹, no GST)</span><input class="inp num r ${rd('rate')}" inputmode="decimal" value="${esc(l.rate)}" id="fu-${i}-rate" data-act="fu-l" data-i="${i}" data-k="rate" aria-label="Rate"></label>
  <label class="fu-c"><span class="fl">GST %</span><select class="sel r ${rd('gst')}" id="fu-${i}-gst" data-act="fu-l" data-i="${i}" data-k="gst" aria-label="GST %">${S.lists.gst.map(g=>`<option ${Number(l.gst)===g?'selected':''}>${g}</option>`).join('')}</select></label>
  <label class="fu-c"><span class="fl">MRP (₹)</span><span class="fu-mrp${lk?' lk':''}">${lk?ic('lock'):''}<input class="inp num r ${rd('mrp')}" inputmode="decimal" value="${esc(l.mrp||'')}" id="fu-${i}-mrp" data-act="fu-l" data-i="${i}" data-k="mrp" aria-label="MRP" ${lk?'readonly title="MRP comes from the bill / parts list and cannot be changed"':''}></span><small class="muted" id="fuw-${i}-mrp" ${nd.mrp?'':'hidden'}>Not on the bill: type it, or leave it for the Manager</small><small class="muted" id="fur-${i}" ${l.mrpFrom==='rate'?'':'hidden'} title="No MRP on the bill: the rate + GST">= rate + GST</small></label>
  <div class="fu-c fu-amt"><span class="fl">Amount</span><b class="num">${fin(amt)}</b>${num(l.amt)>0&&Math.abs(num(l.amt)-amt)>0.5?`<small class="muted">bill ${fin(l.amt)}</small>`:''}</div>
  <button type="button" class="fu-x" data-act="fu-del" data-i="${i}" aria-label="Remove line ${i+1}">${ic('x')}</button>${Object.keys(bd).length?`<small class="fbad">${ic('alert')}<span>Check: ${Object.entries(bd).map(([k,t])=>`${FUL[k]} (${esc(t)})`).join(' · ')}. Look at the bill photo and correct it.</span></small>`:''}</div>`;};
 const c3=`<datalist id="dlbr">${FB().brands.map(b=>`<option value="${esc(b)}">`).join('')}</datalist>${FU.lines.length?`<div class="fu-tbl">${th}${FU.lines.map(line).join('')}</div>`:`<div class="fu-empty">${ic('doc')}<b>No lines yet</b><small class="muted">Read the bill above, or add the lines by hand.</small></div>`}
  ${num(FU.amount)&&FU.lines.length&&Math.abs(num(FU.amount)-tot)>1?`<div class="fu-diff">${ic('alert')}<span>Bill total ${fin(num(FU.amount))} and the lines total ${fin(tot)} differ by ${fin(Math.abs(num(FU.amount)-tot))}. Check the lines.</span></div>`:''}${gb&&FU.lines.length&&Math.abs(gb-gl)>1?`<div class="fu-diff">${ic('alert')}<span>The bill's GST ${fin(gb)} and the lines' GST ${fin(gl)} differ by ${fin(Math.abs(gb-gl))}. Check the GST % and rates.</span></div>`:''}`;
 const r3=`${badN?`<span class="pill p-red">${ic('alert')}${badN} cell${badN>1?'s':''} to check</span>`:''}<button type="button" class="btn" data-act="fu-add">${ic('plus')} Add line</button>`;
 const can=!!(FU.vendor&&FU.lines.length);
 return `${topbar('Upload vendor bill','Read the bill, check every line, send it to the Supervisor.','',steps)}
 <div class="fu-top"><section class="card fu-card">${H(1,'Bill photo or PDF')}${c1}</section><section class="card fu-card">${H(2,'Vendor and bill')}${c2}</section></div>
 <section class="card fu-card">${H(3,'Items',r3,`<span class="fu-cnt">${FU.lines.length}</span>`)}${c3}</section>
 ${FU.dup?`<label class="row" style="font-weight:600"><input type="checkbox" id="fudup"> This is a different bill with the same number</label>`:''}
 <div class="fu-bar"><span class="cell2"><small>Lines</small><b class="num">${FU.lines.length}</b></span><span class="cell2"><small>GST on the lines</small><b class="num">${fin(gl)}</b></span><span class="cell2"><small>Lines total</small><b class="num fu-big">${fin(tot)}</b></span><span class="fu-sp"></span>${can?'':'<small class="muted fu-hint">Pick the vendor and add the lines to send.</small>'}<button class="btn" data-act="fu-clear">Clear</button><button class="btn pri fu-send${can?'':' off'}" data-act="fu-send">${ic('check')} Send to the Supervisor</button></div>`;}};
async function fuFiles(input){const files=[...input.files];if(!files.length)return;keepFu();
 if(files.length>6){toast('Up to 6 pages at a time');return;}
 for(const f of files)if(f.size>8*1024*1024){toast(`${f.name} is bigger than 8 MB`);return;}
 FU.reading=true;FU.readMsg='';render();
 const data=await Promise.all(files.map(f=>new Promise(r=>{const fr=new FileReader();fr.onload=()=>r(fr.result);fr.readAsDataURL(f);})));
 const d=await api('POST','/flow/read',{files:data,store:fuStore()||undefined});FU.reading=false;
 if(!d){render();return;}
 fuPages();FU.pages=files.map(f=>({url:URL.createObjectURL(f),img:/^image\//.test(f.type)}));FU.data=data;FU.files=files.length;FU.readId=null;
 if(!d.ok){FU.readMsg=d.reason;if(!FU.lines.length)FU.lines.push({pno:'',name:'',brand:'',qty:1,rate:'',gst:18,mrp:''});render();return;}
 FU.readId=d.readId;FU.lines=d.lines;FU.readMsg=d.lines.length?'':'No lines found on the bill. Type them.';
 FU.gstin=d.gstin||'';FU.vname=d.vendor||'';if(d.gstin&&!FU.vendor){const m=S.lists.vendors.find(x=>x.active&&x.gstin===d.gstin);if(m)FU.vendor=String(m.id);}if(d.no)FU.invNo=d.no;if(/^\d{4}-\d{2}-\d{2}$/.test(d.date||''))FU.invDate=d.date;if(d.total)FU.amount=d.total;if(d.tax)FU.tax=d.tax;
 const bn=d.lines.reduce((s,l)=>s+Object.keys(fuBad(l)).length,0);toast(`${d.lines.length} lines read.${bn?` ${bn} red cells to check.`:' Check them.'}`);render();}
async function fuLook(i){const l=FU.lines[i];const d=await api('POST','/flow/look',{store:fuStore()||undefined,lines:[{pno:l.pno,name:l.name,brand:l.brand,qty:l.qty,rate:l.rate,gst:l.gst,mrp:l.mrpFrom==='bill'?l.mrp:0,mrpRate:l.mrpFrom==='rate'?num(l.mrp):0}]});
 if(!d||!d.lines[0])return;const x=d.lines[0];Object.assign(l,{part:x.part,inList:x.inList,stock:x.stock,name:l.name||x.name,brand:l.brand||x.brand,hsn:x.hsn,mrp:l.mrpFrom==='bill'?l.mrp:x.mrp||l.mrp,mrpFrom:l.mrpFrom==='bill'?'bill':x.mrpFrom});render();}
// update 26: another billing picked: every line is looked up in its parts again
async function fuLookAll(){if(!FU.lines.length){render();return;}const d=await api('POST','/flow/look',{store:fuStore()||undefined,lines:FU.lines.map(l=>({pno:l.pno,name:l.name,brand:l.brand,qty:l.qty,rate:l.rate,gst:l.gst,mrp:l.mrpFrom==='bill'?l.mrp:0,mrpRate:l.mrpFrom==='rate'?num(l.mrp):0}))});
 if(d)d.lines.forEach((x,i)=>{const l=FU.lines[i];if(!l)return;Object.assign(l,{part:x.part,inList:x.inList,stock:x.stock,hsn:l.hsn||x.hsn,mrp:l.mrpFrom==='bill'?l.mrp:x.mrp||(l.mrpFrom==='list'?'':l.mrp),mrpFrom:l.mrpFrom==='bill'?'bill':x.mrpFrom||(l.mrpFrom==='list'?'':l.mrpFrom)});});render();}
async function fuSend(){keepFu();
 if(!FU.vendor){toast('Pick the vendor');return;}if(!FU.invNo){toast("Type the vendor's bill number");return;}if(!FU.lines.length){toast('Add the items of the bill');return;}
 {const diff=Math.abs(num(FU.amount)-fuTotal());if(num(FU.amount)&&diff>1&&!confirmBox(`Bill total and lines total differ by ${inr(diff,2)}. Send anyway?`))return;}
 {const bn=FU.lines.reduce((s,l)=>s+Object.keys(fuBad(l)).length,0);if(bn&&!confirmBox(`${bn} red cell${bn>1?'s':''} not checked yet. Send anyway?`))return;}
 const body={vendor:+FU.vendor,invNo:FU.invNo,invDate:FU.invDate||S.clock.today,amount:num(FU.amount)||undefined,tax:num(FU.tax)||undefined,store:fuStore()||undefined,notes:FU.notes,readId:FU.readId||undefined,dupOk:!!val('fudup'),
  lines:FU.lines.map(l=>({part:l.part||undefined,pno:l.pno,name:l.name,brand:l.brand,hsn:l.hsn,qty:num(l.qty),rate:num(l.rate),gst:num(l.gst),mrp:num(l.mrp)}))};
 const d=await api('POST','/flow/upload',body);
 if(!d){if(LASTERR&&LASTERR.dup){FU.dup=true;render();}return;}
 let kept=0;const pg=FU.data||[];for(const x of pg){if(await api('POST',`/flow/bills/${d.id}/files`,{data:x}))kept++;}
 toast(kept<pg.length?`${d.msg} ${pg.length-kept} bill page${pg.length-kept>1?'s were':' was'} not kept: open the bill in Uploaded bills and press Add bill photo.`:d.msg);fuReset();await refreshState();go('myup');}

ROUTES.myup={data:async()=>{const [u,s]=await Promise.all([api('GET','/flow/uploads'),PAYS||SUP?api('GET','/stk/log'):null]);return {rows:((u||{}).rows)||[],stk:s};},view:d=>{const rows=(d||{}).rows||[],sk=(d||{}).stk;
 return `${topbar(CASH?'My uploads':'Uploaded vendor bills',ONLY?`${esc(STORES()[ONLY]||ONLY)} bills and where each one is now`:'Bike Pharma bills and where each one is now',`<button class="btn pri" data-go="upload">${ic('upload')} Upload bill</button>`)}
 ${card('Bills',table(['Bill','Vendor','Bill date','Items','Amount','Now','Uploaded','Photo'],rows.map(b=>`<tr class="click" data-act="fbill" data-id="${b.id}"><td><div class="cell2"><b class="mono">${esc(b.inv_no)}</b><small class="mono">${esc(b.no)}</small></div></td><td>${esc(b.vendor_name)}</td><td>${esc(dmy(b.inv_date))}</td><td class="num">${b.items}</td><td class="num">${inr(b.amount)}</td><td>${stagePill(b.stage)}</td><td class="mono" style="white-space:nowrap">${esc(b.at)}</td><td data-stop>${bfBtn(b.id,b.files,true,1)}</td></tr>`),'No bill uploaded yet'))}
 ${sk?card('Bought outside for job cards',table(['When','Job card','Part','Pieces','Bought from','Price paid','MRP','By'],(sk.rows||[]).map(r=>`<tr><td class="mono" style="white-space:nowrap">${esc(dmy(r.at))}</td><td><div class="cell2"><b>#${esc(r.jc||'—')}</b><small class="mono">${esc(r.plate)}${r.model?' · '+esc(r.model):''}</small></div></td><td><div class="cell2"><b>${esc(r.name)}</b><small class="mono">${esc(r.pno)}${r.brand?' · '+esc(r.brand):''}</small></div>${r.isNew?pill('New part','orange'):''}${r.told?'':pill('Not on the parts request','red')}</td><td class="num">${r.q}</td><td>${esc(r.src||'—')}</td><td class="num">${r.paid!=null?inr(r.paid,2):'—'}</td><td class="num">${r.mrp!=null?inr(r.mrp,2):'—'}</td><td>${esc(r.who)}</td></tr>`),'Nothing bought outside in the last '+(sk.days||60)+' days'),'',`parts requests added to stock · last ${sk.days||60} days`):''}`;}};

// ---- 3 · supervisor: New stock
ROUTES.newstock={data:()=>api('GET',`/flow/new-stock?${qs({tab:UI.nst||'Pending'})}`),view:d=>{d=d||{tab:'Pending',counts:{},rows:[]};
 return `${topbar(ONLY?'New stock':SUP?'Uploaded bills':'Uploaded bills · Supervisor',`Stage 3 · Supervisor · check the discount and give each item to its counter or section (Tyre, Oil, Battery) · ${FB().tatHours||24} h time`)}
 ${subnav(Object.keys(d.counts).map(k=>[k,k,d.counts[k],k==='Pending'&&d.counts[k]?'blink':'']),d.tab,'nst')}
 ${card(d.tab,table(['Bill','Bill date','Items','Brands','Progress','Time',''],d.rows.map(b=>`<tr class="click" data-act="fbill" data-id="${b.id}"><td><div class="cell2"><b>${esc(b.vendor)}</b><small class="mono">${esc(b.invNo)} · ${esc(b.no)}</small></div></td><td>${esc(dmy(b.invDate))}</td><td class="num">${b.items}</td><td><small>${esc(b.brands.join(', ')||'—')}</small></td>
  <td><small>${[b.pending&&`${b.pending} pending`,b.assigned&&`${b.assigned} assigned`,b.priced&&`${b.priced} priced`,b.stocked&&`${b.stocked} in stock`].filter(Boolean).join(' · ')}</small></td><td>${b.status==='Inventory updated'?pill('Done','green'):tatTag(b.tat)}</td><td>${ic('chev')}</td></tr>`),d.tab==='Pending'?'No uploaded bill waiting':'Nothing here'))}`;}};

// ---- the bill of the flow: supervisor assigns here; others see where it is
// update 26: the parts list a bill is for (words on screen), the item's part in it (or NEW), and where the write is
const SWN={BS:'Bike Surgeon parts list',ML:'The Moto Lab parts list'};
const isLiveSt=s=>s==='BS'||s==='ML';
const bwPill=l=>!l.bw?'':l.bw==='done'?pill('In the parts list','green'):l.bw==='err'?pill('Not in the parts list','red'):l.bw==='unsure'?pill('Check the parts list','orange'):pill('Writing…','blue');
const pcsNote=l=>l.rcv<l.qty||l.dmg?`<small class="fwarn">${[l.rcv<l.qty&&`${l.qty-l.rcv} short`,l.dmg&&`${l.dmg} damaged`].filter(Boolean).join(', ')} · ${l.good} go in</small>`:'';
const mInfo=(m,store)=>!isLiveSt(store)?'':m?`<small class="fmatch">${ic('check','i sm')} In the list: ${esc(m.name)} · <span class="mono">${esc(m.pno)}</span> · stock ${m.stock} · MRP ${inr(m.mrp,2)}${m.rack?` · rack ${esc(m.rack)}`:''}</small>`:`<small>${pill('NEW part','orange')} <span class="muted">added to the ${esc(SWN[store])} at the approval</span></small>`;
// Sam 4 Dec 2026 (point 1): the Supervisor changes nothing on the bill. Each item gets its counter (it comes from the brand: the
// counter with that brand's 2 logos; a brand no counter has, he picks) and a remark where something is not right. Save keeps
// them; Send to the Manager sends the whole bill. The Manager sees the remarks and changes what is needed (selling price page).
const REMS=['Box MRP differs','Damaged','Missing piece','Qty different'];
const ctrLogos=c=>(FB().counters[c]||[]).map(b=>blogo(b,'blg-chip')).join('');
const remNote=l=>l.remark?`<small class="frem">${ic('msg')}<span>${esc(l.remark)}${l.remBy?` · ${esc(l.remBy)}`:''}</span></small>`:'';
const bfBtn=(id,n,add,sm)=>n?`<button type="button" class="btn${sm?' sm':''}" data-act="bfiles" data-id="${id}">${ic('cam')} Bill photo${n>1?` · ${n}`:''}</button>`:add?`<button type="button" class="btn${sm?' sm':''}" data-act="bfiles" data-id="${id}">${ic('cam')} Add bill photo</button>`:'';
function remChips(id){const el=document.getElementById('arm-'+id);if(!el)return;const p=el.value.split('·').map(x=>x.trim());
 document.querySelectorAll(`[data-act="arem"][data-id="${id}"]`).forEach(c=>c.classList.toggle('on',p.includes(c.dataset.r)));
 const s=document.getElementById('ac-'+id),lg=document.getElementById('acl-'+id);if(s){s.classList.toggle('need',!s.value);if(lg)lg.innerHTML=ctrLogos(s.value);}}
const asgLines=()=>[...document.querySelectorAll('[data-arow]')].map(r=>{const i=+r.dataset.arow,c=document.getElementById('ac-'+i),m=document.getElementById('arm-'+i);return {id:i,...(c?{ctr:c.value}:{}),remark:m?m.value.trim():''};});
ROUTES.fbill={data:()=>api('GET',`/flow/bills/${UI.param}`),view:d=>{if(!d)return topbar('Vendor bill','Not found');const b=d.bill;
 const ctrs=Object.keys(d.counters),ml=b.store==='ML',cadd=b.kind==='counter',step=!!d.send;
 const ro=l=>`<div class="frow"><div class="fcell fwide"><b>${esc(l.name)}</b><small class="mono">${pnoTxt(l.pno)}</small>${CTR?'':mInfo(l.match,b.store)}${remNote(l)}</div><div class="fcell"><span class="fl">Brand</span><span>${blogo(l.brand,'blg-chip')}${esc(l.brand||'—')}</span></div>${ml?'':`<div class="fcell"><span class="fl">Counter</span><span>${ctrLogos(l.ctr)}${esc(ctrName(l.ctr)||'—')}</span></div>`}<div class="fcell"><span class="fl">Qty</span><b class="num">${l.qty}</b>${pcsNote(l)}</div><div class="fcell"><span class="fl">MRP</span>${mrpTxt(l)}</div>
  ${l.disc!=null&&l.disc>=0?`<div class="fcell"><span class="fl">Purchase disc.</span>${l.disc} %</div>`:''}${l.rate!=null&&!cadd?`<div class="fcell"><span class="fl">Rate</span>${inr(l.rate,2)}</div>`:''}${l.sell&&ml?`<div class="fcell"><span class="fl">Selling</span>${inr(l.sell,2)}</div>`:''}<div class="fcell"><span class="fl">Status</span>${lstPill(l.st)}${bwPill(l)}${l.shelf?`<small>Shelf ${esc(l.shelf)}</small>`:''}${(l.bw==='err'||l.bw==='unsure')&&l.bwErr?`<small class="fwarn">${esc(l.bwErr)}</small>`:''}</div></div>`;
 const ed=l=>{if(l.st!=='pending')return ro(l);const hint=!ml&&!l.ctr?(ctrOfB(l.brand)?'':`No counter has ${esc(l.brand||'this brand')}: pick one`):'';
  return `<div class="frow" data-arow="${l.id}"><div class="fcell fwide"><b>${esc(l.name)}</b><small class="mono">${pnoTxt(l.pno)}${l.hsn?` · HSN ${esc(l.hsn)}`:''}</small>${mInfo(l.match,b.store)}</div>
  <div class="fcell"><span class="fl">Brand</span><span>${blogo(l.brand,'blg-chip')}${esc(l.brand||'—')}</span></div><div class="fcell"><span class="fl">Qty</span><b class="num">${l.qty}</b></div><div class="fcell"><span class="fl">MRP (bill)</span>${mrpTxt(l)}</div>
  ${ml?'':`<label class="fcell actr"><span class="fl">Counter</span><select class="sel ${l.ctr?'':'need'}" id="ac-${l.id}" data-keep data-act="actr" data-id="${l.id}"><option value="">Pick the counter or section</option><optgroup label="Counters">${ctrs.map(c=>`<option value="${c}" ${c===l.ctr?'selected':''}>${esc(ctrLabel(c))}</option>`).join('')}</optgroup>${secOpts(l.ctr)}</select><span class="row actl" id="acl-${l.id}">${ctrLogos(l.ctr)}</span>${hint?`<small class="fneed">${hint}</small>`:''}</label>`}
  <div class="fcell frm"><label class="fl" for="arm-${l.id}">Remark · only if something is not right</label><input class="inp" id="arm-${l.id}" data-keep data-arm="${l.id}" value="${esc(l.remark)}" maxlength="200" placeholder="All OK" autocomplete="off">
  <span class="chips">${REMS.map(r=>`<button type="button" class="chip sm ${(l.remark||'').split('·').map(x=>x.trim()).includes(r)?'on':''}" data-act="arem" data-id="${l.id}" data-r="${esc(r)}">${esc(r)}</button>`).join('')}</span></div></div>`;};
 const pend=d.lines.filter(l=>l.st==='pending').length;
 const photo=bfBtn(b.id,d.files,d.addFile);
 return `${topbar(`${esc(b.vendor)}${cadd?'':` · ${esc(b.invNo)}`}`,`${esc(b.no)}${cadd?'':` · bill date ${esc(dmy(b.invDate))}`} · ${cadd?'added':'uploaded'} by ${esc(b.by)}${isLiveSt(b.store)?` · for ${esc(b.storeName)}`:''}${b.readNote&&!cadd?` · ${esc(b.readNote)}`:''}`,`${photo}${stagePill(b.stage)} ${tatTag(d.tat)}${OWNER&&!cadd?`<button class="btn" data-act="bill-remove" data-id="${b.id}">${ic('x')} Remove</button>`:''}`)}
 ${b.amount!=null&&!cadd?`<div class="kpis">${kpi('Bill amount',inr(b.amount,2))}${b.gstBill!=null?kpi('Bill GST',inr(b.gstBill,2)):''}${kpi('Due date',esc(dmy(b.due)))}${kpi('Items',d.lines.length)}</div>`:''}
 ${step&&pend?card('Give counters, write remarks',`${BOSS?`<small class="fwarn">The Supervisor has not sent this bill yet. You can do it: check the counters and remarks, then press Done · set the price.</small>`:''}<small class="muted">Do not change anything on the bill. Give each item its counter${ml?'':' (it comes from the brand)'} and write a remark only where something is not right: the box MRP is different, a piece is damaged or missing, or the quantity is different. The Manager sees your remarks and changes what is needed.</small>${d.lines.map(ed).join('')}
  <div class="row asg-bar"><button type="button" class="btn" data-act="asave" data-id="${b.id}">Save</button><button type="button" class="btn pri" data-act="asend" data-id="${b.id}">${BOSS?`${ic('tag')} Done · set the price`:`${ic('check')} Send to the Manager`}</button><span class="muted">${plural(pend,'item')}${BOSS?'':' · the Manager gets a popup at once'}</span></div>`):card('Items',d.lines.map(ro).join('')||'<div class="empty">No items for you on this bill</div>')}
 ${BOSS&&b.stage==='ganesh'?`<div class="row"><button class="btn pri" data-act="pbill" data-id="${b.id}">${ic('tag')} Check and set the selling price</button></div>`:''}
 ${(d.writes||[]).length?card('Changes in the parts list',table(['When','Who','Part','What','Old','New'],d.writes.map(w=>`<tr><td class="mono" style="white-space:nowrap"><small>${esc(w.at)}</small></td><td>${esc(w.who)}</td><td><div class="cell2"><b>${esc(w.name)}</b><small class="mono">${esc(w.pno)}</small></div></td><td>${esc(w.what)}</td><td class="num">${esc(w.old??'—')}</td><td class="num">${esc(w.new??'—')}</td></tr>`)),'',`${esc(SWN[b.store]||'')} · who, when, old → new`):''}`;}};

// ---- 4 · manager: check and set the selling price
// Sam 4 Dec 2026 (point 1): the Manager changes everything here: the MRP, the pieces received and damaged, the purchase
// discount (% off MRP), the counter and the part in the list, then the selling price, the discounts, GST and the alert. The
// Supervisor's remarks show on each item; each bill has its Bill photo. A counter's Add inventory has no bill price: the
// purchase discount is typed.
const pmOf=l=>UI.plink&&l.id in UI.plink?UI.plink[l.id]:l.match;
// Sam 18 Dec 5:29 PM IST: a bill line may come without an MRP (the Manager types it) or with the rate + GST as its MRP
const mrpTxt=l=>l.mrp>0?`${inr(l.mrp,2)}${l.mrpBy==='rate'?'<small class="muted">rate + GST</small>':''}${l.disc!=null&&l.disc<0?'<small class="fwarn">below the rate with GST</small>':''}`:'<b>—</b><small class="muted">the Manager types it</small>';
const pnoTxt=p=>p?esc(p):'<span class="pnone" title="Not on the bill: the Manager types it on Waiting for price">no part no.</span>';
const PBULK=OWNER||(ROLE==='manager'&&!ONLY);   // Sam 16 Dec 3:59 PM IST: Bulk set on Waiting for price is Ganesh's (and the owners')
// Sam 19 Dec 2026: a Bike Surgeon item shows no selling % / selling ₹ / margin: it sells at the MRP and the Customer / Mechanic /
// Wholesaler % are off the MRP (MRP − 12 % for a mechanic). The Moto Lab (no discounts) keeps its selling %, empty = the MRP.
ROUTES.pricing={data:()=>api('GET',`/flow/pricing?${qs({tab:UI.pt||''})}`),view:d=>{d=d||{tab:'waiting',rows:[],waiting:0,doneToday:0,notIn:0};const wait=d.tab==='waiting';
 const one=UI.param?+UI.param:0,all=d.rows,rows=one?all.filter(l=>l.bill===one):all;
 const writes=rows.some(l=>l.write),handOnly=rows.some(l=>isLiveSt(l.store)&&!l.write),ctrs=Object.keys(d.counters||FB().counters);
 const row=l=>{const ml=l.store==='ML',c0=l.cost!=null&&l.cost>0?l.cost:null,m=pmOf(l),dr=l.draft||{},dv=(k,b)=>dr[k]!=null&&dr[k]!==''?dr[k]:b,dctr=dv('ctr',l.ctr),dgst=Number(dv('gst',l.gst));
  if(!wait)return `<div class="frow" data-prow="${l.id}" data-cost="${c0??''}" data-mrp="${l.mrp}"><label class="fcell fck"></label>
  <div class="fcell fwide"><b>${esc(l.name)}</b><small class="mono">${esc(l.pno)} · ${esc(l.brand||'—')}${ml?'':` · ${esc(ctrName(l.ctr))}`} · qty ${l.qty}</small><small>${esc(l.vendor)}${l.kind==='counter'?'':` ${esc(l.invNo)}`}${isLiveSt(l.store)?` · ${esc(l.storeName)}`:''}</small>${mInfo(l.match,l.store)}${remNote(l)}${pcsNote(l)}</div>
  <div class="fcell"><span class="fl">MRP</span><b class="num">${inr(l.mrp,2)}</b></div><div class="fcell"><span class="fl">Purchase</span><b class="num">${inr(l.cost,2)}</b><small class="muted">${l.disc} % off MRP</small></div>
  ${ml?`<div class="fcell"><span class="fl">Selling ₹ · margin</span><b class="num">${l.sell?inr(l.sell,2):'—'}</b><small class="muted">${l.sell&&l.cost?`+${inr(l.sell-l.cost,2)} · ${l.sellPct} %`:''}</small></div>`:''}
  ${ml?'':`<div class="fcell"><span class="fl">Customer / Mech / Whole</span><small>${l.dUser??0} / ${l.dMech??0} / ${l.dWhole??0} %</small></div>`}<div class="fcell"><span class="fl">GST · alert</span><small>${l.gst} % · ${esc(l.alert??'—')}</small></div>
  <div class="fcell"><span class="fl">Priced</span><small>${esc(l.prBy||'')} ${esc((l.prAt||'').slice(11,16))}</small></div>
  <div class="fcell">${bwPill(l)}${(l.bw==='err'||l.bw==='unsure')?`<button class="btn sm pri" data-act="bwagain" data-id="${l.id}" data-again="${l.bw==='unsure'?1:''}">Write again</button><button class="btn sm" data-act="bwdone" data-id="${l.id}">Already in</button>`:''}</div>
  <small class="fwarn">${(l.bw==='err'||l.bw==='unsure')&&l.bwErr?esc(l.bwErr):''}</small></div>`;
  return `<div class="frow prow" data-prow="${l.id}" data-cost="${c0??''}" data-mrp="${l.mrp}"><label class="fcell fck"><input type="checkbox" data-psel="${l.id}" id="psel-${l.id}" data-keep aria-label="Pick ${esc(l.name)}"></label>
  <div class="fcell fwide"><b>${esc(l.name)}</b><small class="mono">${pnoTxt(l.pno)} · ${esc(l.brand||'—')} · qty ${l.qty}${l.hsn?` · HSN ${esc(l.hsn)}`:''}</small>${l.pno?'':`<label class="ppn"><span class="fl">Part no. *</span><input class="inp mono need" id="ppn-${l.id}" data-keep value="${esc(dv('pno',''))}" placeholder="Type the part no." autocomplete="off" aria-label="Part no. of ${esc(l.name)}"><small class="fneed">Not on the bill: type it${isLiveSt(l.store)?', or pick the same part in the list':''}</small></label>`}${one?'':`<small>${esc(l.vendor)}${l.kind==='counter'?'':` ${esc(l.invNo)}`}${isLiveSt(l.store)?` · ${esc(l.storeName)}`:''}</small>`}${mInfo(m,l.store)}${remNote(l)}${isLiveSt(l.store)?`<button type="button" class="btn sm" data-act="plink" data-id="${l.id}" style="align-self:flex-start">${ic('search')} ${m?'Another part?':'Same as a part in the list?'}</button>`:''}</div>
  <label class="fcell"><span class="fl">MRP (₹)</span><input class="inp num${num(dv('mrp',l.mrp))>0?'':' need'}" id="pm2-${l.id}" data-keep data-pr="${l.id}" inputmode="decimal" value="${esc(dv('mrp',l.mrp>0?l.mrp:''))}">${l.mrp>0?'':'<small class="fneed">Not on the bill: type it</small>'}${l.mrp>0&&l.mrpBy==='rate'?'<small class="muted">rate + GST: check the box</small>':''}${l.mrp>0&&c0!=null&&c0>l.mrp+0.5?'<small class="fneed">Below the purchase price: check it</small>':''}${l.mrpBill&&Math.abs(l.mrpBill-l.mrp)>0.004?`<small class="muted">bill ${inr(l.mrpBill,2)}</small>`:''}${m&&isLiveSt(l.store)&&Math.abs(num(m.mrp)-l.mrp)>0.004?`<small class="fneed">List has ${inr(m.mrp,2)}</small>`:''}</label>
  <label class="fcell"><span class="fl">Received</span><input class="inp num" id="prc-${l.id}" data-keep data-pr="${l.id}" inputmode="numeric" value="${esc(dv('rcv',l.rcv))}"><small class="muted">of ${l.qty}</small></label>
  <label class="fcell"><span class="fl">Damaged</span><input class="inp num" id="pdm-${l.id}" data-keep data-pr="${l.id}" inputmode="numeric" value="${esc(dv('dmg',l.dmg))}"><small class="muted" id="pgood-${l.id}"></small></label>
  <label class="fcell"><span class="fl">Purchase disc. %</span><input class="inp num ${c0==null?'need':''}" id="pd-${l.id}" data-keep data-pr="${l.id}" inputmode="decimal" value="${esc(dv('disc',l.disc??''))}"${dr.disc!=null?' data-dirty="1"':''} placeholder="${c0==null?'Type it':''}">${l.discBill!=null&&l.disc!=null&&Math.abs(l.discBill-l.disc)>0.004?`<small class="muted">bill ${l.discBill} %</small>`:''}</label>
  <div class="fcell"><span class="fl">Purchase ₹ (GST)</span><b class="num" id="pcost-${l.id}">${c0!=null?inr(c0,2):'—'}</b></div>
  ${ml?'':`<label class="fcell"><span class="fl">Counter</span><select class="sel" id="pc-${l.id}" data-keep data-pr="${l.id}">${ctrs.includes(dctr)||SECS()[dctr]?'':'<option value="">Pick</option>'}<optgroup label="Counters">${ctrs.map(c=>`<option value="${c}" ${c===dctr?'selected':''}>${esc(c)}</option>`).join('')}</optgroup>${secOpts(dctr)}</select><span class="row actl" id="pcl-${l.id}">${ctrLogos(dctr)}</span></label>`}
  ${ml?`<label class="fcell"><span class="fl">Selling % on purchase</span><input class="inp num" id="pp-${l.id}" data-keep data-pr="${l.id}" inputmode="decimal" value="${esc(dv('sellPct',l.sellPct??''))}"></label>
  <div class="fcell"><span class="fl">Selling ₹ · margin</span><b class="num" id="ps-${l.id}">—</b><small id="pmg-${l.id}" class="muted"></small></div>`:''}
  ${ml?'<div class="fcell"><small class="muted">The Moto Lab sells at the selling price (no discounts)</small></div>':[['pu','Customer %','dUser'],['pmc','Mechanic %','dMech'],['pw','Wholesaler %','dWhole']].map(([k,t,f])=>`<label class="fcell"><span class="fl">${t}</span><input class="inp num" id="${k}-${l.id}" data-keep data-pr="${l.id}" inputmode="decimal" value="${esc(dv(f,l[f]??''))}" placeholder="0"></label>`).join('')}
  <label class="fcell"><span class="fl">GST %</span><select class="sel" id="pg-${l.id}" data-keep data-pr="${l.id}">${[...new Set([...S.lists.gst,dgst])].map(g=>`<option ${dgst===g?'selected':''}>${g}</option>`).join('')}</select></label>
  <label class="fcell"><span class="fl">Alert at</span><input class="inp num" id="pa-${l.id}" data-keep data-pr="${l.id}" inputmode="numeric" value="${esc(dv('alert',l.alert??l.alertNow??''))}"><small class="muted">low stock</small></label>
  <div class="fcell"><span class="fl">Time</span>${tatTag(l.tat)}<label class="row" style="font-size:11.5px;font-weight:600"><input type="checkbox" id="pl-${l.id}" data-keep${dr.lossOk?' checked':''}> Sell below cost</label></div>
  <small class="fwarn" id="pwn-${l.id}"></small></div>`;};
 // one block per bill: its vendor, bill no., the Supervisor's remarks and the Bill photo
 const groups=[];for(const l of rows){let g=groups.find(x=>x.bill===l.bill);if(!g){g={bill:l.bill,l0:l,rows:[]};groups.push(g);}g.rows.push(l);}
 const head=g=>{const l=g.l0,n=(d.files||{})[g.bill]||0,rem=g.rows.filter(x=>x.remark).length;
  return `<div class="pgrp"><span class="cell2"><b>${esc(l.vendor)}${l.kind==='counter'?'':` · <span class="mono">${esc(l.invNo)}</span>`}</b><small>${plural(g.rows.length,'item')}${rem?` · ${plural(rem,'remark')}`:''}${isLiveSt(l.store)?` · ${esc(l.storeName)}`:''}${l.kind==='counter'?' · no vendor bill: type the purchase discount':''}</small></span><span class="row">${wait&&g.rows.length>1?`<button type="button" class="btn sm" data-act="ptick" data-id="${g.bill}">${ic('check')} Pick all</button>`:''}${l.kind==='counter'?'':bfBtn(g.bill,n,false,1)}<button type="button" class="btn sm" data-act="fbill" data-id="${g.bill}">Open bill</button>${wait&&PBULK?`<button type="button" class="btn sm${(UI.pbulk||{})[g.bill]?' on':''}" data-act="pbulk" data-id="${g.bill}" aria-expanded="${!!(UI.pbulk||{})[g.bill]}" title="Set the discounts of every item of this bill at once">${ic('sliders')} ${(UI.pbulk||{})[g.bill]?'Hide':'Bulk set'}</button>`:''}</span></div>`;};
 // Sam 16 Dec 3:59 PM IST: Ganesh's bulk tools for one bill: tick all, set the purchase discount, then the customer, mechanic and
 // wholesaler discounts on the ticked items, Save (the bill stays here), check, then Done (every item into the parts list)
 const pbar=g=>{const b=g.bill,ml=g.l0.store==='ML',last=g.rows.filter(x=>x.drAt).sort((x,y)=>x.drAt<y.drAt?1:-1)[0];
  return `<div class="pbulk" data-pbill="${b}"><label class="row pball"><input type="checkbox" id="pba-${b}" data-act="pball" data-id="${b}"> <b>Select all ${g.rows.length}</b><small class="muted">then set the discount and press Set on ticked</small></label>
  <div class="row pbrow"><label class="fcell"><span class="fl">Purchase disc. %</span><input class="inp num" id="pbd-${b}" data-keep inputmode="decimal" placeholder="e.g. 25"></label><button type="button" class="btn sm" data-act="pbset" data-k="disc" data-id="${b}">Set on ticked</button><small class="muted">${ml?'An empty selling % sells at the MRP.':'The Customer, Mechanic and Wholesaler % are off the MRP.'}</small></div>
  ${ml?'':`<div class="row pbrow">${[['pbu','Customer %'],['pbm','Mechanic %'],['pbw','Wholesaler %']].map(([k,t])=>`<label class="fcell"><span class="fl">${t}</span><input class="inp num" id="${k}-${b}" data-keep inputmode="decimal" placeholder="0"></label>`).join('')}<button type="button" class="btn sm" data-act="pbset" data-k="dis" data-id="${b}">Set on ticked</button></div>`}
  <div class="row pbrow"><button type="button" class="btn" data-act="pbsave" data-id="${b}">Save</button><button type="button" class="btn pri" data-act="pbdone" data-id="${b}">${ic('check')} Done · into the parts list</button><small class="muted">${last?`Saved ${esc(String(last.drAt).slice(11,16))} · ${esc(last.drBy)} · it stays here until Done`:'Save keeps the bill here. Done puts every item of this bill into the parts list.'}</small></div></div>`;};
 return `${topbar(ONLY?'New stock · selling price':'Set price',ONLY?`${esc(STORES()[ONLY]||ONLY)} · check the MRP, pieces and purchase discount, then the selling price · it goes into the parts list`:'Stage 4 · Manager · check the MRP, pieces, purchase discount and counter, then the Customer / Mechanic / Wholesaler % · they are % off the MRP')}
 ${subnav([['waiting','Waiting',d.waiting,d.waiting?'blink':''],['done',d.notIn?'Priced · not in the list yet':'Priced today',d.notIn||d.doneToday,d.notIn?'blink':'']],d.tab,'pt')}
 ${wait&&!ONLY&&!one?(n=>n?`<button class="nsbar blink" data-go="newstock">${ic('box')} Uploaded bills <b>${n}</b><small>${n>1?'bills are':'bill is'} still with the Supervisor: open one and do it yourself if he has not</small></button>`:'')((S.flow||{badges:{}}).badges.newStock||0):''}
 ${d.notIn&&wait?`<b style="color:var(--redT)">${d.notIn} approved item${d.notIn>1?'s are':' is'} not in the parts list yet. Open "Priced" to write again.</b>`:''}
 ${one?`<div class="demo between"><span>Showing one bill${groups.length?'':': nothing on it waits here now'}.</span><button type="button" class="btn sm" data-go="pricing">Show all bills</button></div>`:''}
 ${card(wait?'Waiting for price':'Priced today',groups.map(g=>head(g)+(wait&&PBULK&&(UI.pbulk||{})[g.bill]?pbar(g):'')+g.rows.map(row).join('')).join('')||`<div class="empty">${wait?'Nothing waiting for a price':'Nothing priced today'}</div>`)}
 ${wait&&rows.length?`<div class="row"><button class="btn pri" data-act="price" style="padding:12px 22px">${ic('check')} ${writes?'Approve: stock + prices into the parts list':'Update picked items'}</button><span class="muted">${writes?'Picked items go into the parts list with stock, prices, GST and alert. New parts are added. Every change is logged.':'Counters can put them into stock after this.'}${handOnly?' Writing is off for some items: their pieces are added to the stock by hand.':''}</span></div>`:''}`;}};
// the Manager's approval of items (the Approve button, or Done of one bill): checks each item, then into the parts list
function priceApprove(ids,ask){const rows=(DATA||{}).rows||[],o=k=>val(k)===''?undefined:num(val(k)),lines=[];
   for(const i of ids){const l=rows.find(x=>x.id===i);if(!l)continue;const pd=document.getElementById('pd-'+i);
    const x={id:i,sellPct:val('pp-'+i),dUser:num(val('pu-'+i)),dMech:num(val('pmc-'+i)),dWhole:num(val('pw-'+i)),lossOk:!!val('pl-'+i),gst:num(val('pg-'+i)),alert:o('pa-'+i),mrp:o('pm2-'+i),rcv:o('prc-'+i),dmg:o('pdm-'+i)};
    if(document.getElementById('pc-'+i))x.ctr=val('pc-'+i);
    if(pd&&(pd.dataset.dirty==='1'||!(l.cost>0)))x.disc=o('pd-'+i);
    if(UI.plink&&i in UI.plink)x.part=UI.plink[i]?UI.plink[i].id:null;
    const npn=!!document.getElementById('ppn-'+i);if(npn){const m=pmOf(l);x.pno=val('ppn-'+i).trim()||(m&&m.pno)||'';}
    const bad=npn&&!x.pno?'type the part no.':!(x.mrp>0)?'type the MRP':!(l.cost>0)&&x.disc==null?'type the purchase discount %':l.store!=='ML'&&x.ctr===''?'pick the counter':'';
    if(bad){toast(`${l.name}: ${bad}`);const el=document.getElementById((bad.includes('part no')?'ppn-':bad.includes('MRP')?'pm2-':bad.includes('selling')?'pp-':bad.includes('discount')?'pd-':'pc-')+i);if(el)el.focus();return true;}
    lines.push(x);}
   const w=rows.filter(l=>ids.includes(l.id)&&l.write).length;
   if(ask?!confirmBox(ask):w&&!confirmBox(`${w} item${w>1?'s go':' goes'} into the parts list now: stock, MRP, discounts, GST and alert. Approve?`))return true;
   lines.forEach(l=>{l.sellPct=String(l.sellPct??'').trim()===''?null:num(l.sellPct);});act('POST','/flow/price',{lines},async()=>{for(const l of lines)if(UI.plink)delete UI.plink[l.id];await load();});return true;}
// Sam 16 Dec 3:59 PM IST: Bulk set on Waiting for price. The items of one bill on the page; what is typed on one item as it is
// (empty stays empty) for Save; the purchase discount set on one item: its selling % follows the MRP when it was empty or at the MRP
const pbRows=bill=>((DATA||{}).rows||[]).filter(l=>l.bill===+bill);
// the Select all box shows ticked when every item of that bill is ticked (after a Save the page is drawn again)
function pbSync(){document.querySelectorAll('[data-pbill]').forEach(w=>{const c=document.getElementById('pba-'+w.dataset.pbill);if(!c)return;const r=pbRows(w.dataset.pbill).map(l=>document.querySelector(`[data-psel="${l.id}"]`)).filter(Boolean);c.checked=r.length>0&&r.every(x=>x.checked);});}
function priceRaw(l){const i=l.id,pd=document.getElementById('pd-'+i),x={id:i,mrp:val('pm2-'+i),rcv:val('prc-'+i),dmg:val('pdm-'+i),sellPct:val('pp-'+i),
 dUser:val('pu-'+i),dMech:val('pmc-'+i),dWhole:val('pw-'+i),gst:val('pg-'+i),alert:val('pa-'+i),lossOk:!!val('pl-'+i)};
 if(document.getElementById('ppn-'+i))x.pno=val('ppn-'+i);
 if(document.getElementById('pc-'+i))x.ctr=val('pc-'+i);
 if(pd&&(pd.dataset.dirty==='1'||!(l.cost>0)))x.disc=val('pd-'+i);
 return x;}
function pbDisc(l,disc){const i=l.id,row=document.querySelector(`[data-prow="${i}"]`),pd=document.getElementById('pd-'+i),pp=document.getElementById('pp-'+i);if(!row||!pd)return;
 const mrp=num(val('pm2-'+i))||+row.dataset.mrp,c0=row.dataset.cost===''?null:+row.dataset.cost,maxOf=c=>c>0&&mrp>0?Math.floor((mrp/c-1)*10000)/100:null;
 const before=pd.dataset.dirty==='1'||c0==null?(pd.value.trim()===''?null:R2(mrp*(1-num(pd.value)/100))):c0,mx0=maxOf(before);
 const atMrp=!pp||pp.value.trim()===''||(mx0!=null&&Math.abs(num(pp.value)-mx0)<0.005);
 pd.value=String(disc);pd.dataset.dirty='1';
 if(pp&&atMrp)pp.value='';
 priceLive(i,'pd');}
// the live sums of one item while the Manager types: purchase price, pieces that go in, selling price, margin, warnings
function priceLive(id,src){const row=document.querySelector(`[data-prow="${id}"]`),g=k=>document.getElementById(`${k}-${id}`);if(!row||!g('pd'))return;
 const c0=row.dataset.cost===''?null:+row.dataset.cost,mrpEl=g('pm2'),dEl=g('pd'),mrp=mrpEl?num(mrpEl.value):+row.dataset.mrp;if(mrpEl)mrpEl.classList.toggle('need',!(mrp>0));
 let cost=null,disc=null;
 if(dEl&&(dEl.dataset.dirty==='1'||c0==null)){disc=dEl.value.trim()===''?null:num(dEl.value);cost=disc==null||!(mrp>0)?null:R2(mrp*(1-disc/100));}
 else{cost=c0;disc=mrp>0&&cost!=null?R2((mrp-cost)/mrp*100):null;if(dEl&&src!=='pd'&&disc!=null)dEl.value=String(disc);}
 const pc=g('pcost');if(pc)pc.textContent=cost!=null?inr(cost,2):'—';
 const qty=+((DATA&&DATA.rows||[]).find(x=>x.id===+id)||{}).qty||0,rcv=g('prc')?num(g('prc').value):qty,dmg=g('pdm')?num(g('pdm').value):0,gd=g('pgood');
 if(gd)gd.textContent=rcv<qty||dmg?`${Math.max(0,rcv-dmg)} go in`:'';
 const cs=g('pc'),cl=g('pcl');if(cs&&cl)cl.innerHTML=ctrLogos(cs.value);
 const p=g('pp'),out=g('ps'),mg=g('pmg'),wn=g('pwn'),pct=!p||p.value.trim()===''?null:num(p.value);
 if(src){const ck=document.querySelector(`[data-psel="${id}"]`);if(ck)ck.checked=true;}
 // Sam 19 Dec 2026: no selling % = the MRP (a Bike Surgeon item has no box; a Moto Lab item's empty box)
 if(p)p.placeholder=cost>0&&mrp>0?`= MRP (max ${Math.floor((mrp/cost-1)*10000)/100})`:'';
 const w=[];
 if(!(mrp>0))w.push('Type the MRP.');
 if(qty&&(!(Number.isInteger(rcv)&&rcv>=0&&rcv<=qty)))w.push(`Received must be 0 to ${qty}.`);else if(!(Number.isInteger(dmg)&&dmg>=0&&dmg<=rcv))w.push(`Damaged must be 0 to ${rcv}.`);
 if(cost==null)w.push(c0==null?'Type the purchase discount % (no bill price).':'Type the purchase discount %.');
 else if(!(disc>=0&&disc<100))w.push(disc<0?`The purchase price ${inr(cost,2)} is above the MRP. Check the MRP.`:'Purchase discount must be 0 to 99 %.');
 const atMrp=pct==null&&cost!=null&&mrp>0;
 if(cost==null||(pct==null&&!atMrp)){if(out)out.textContent='—';if(mg)mg.textContent='';}
 else{const sell=atMrp?mrp:R2(cost*(1+pct/100));if(out)out.textContent=inr(sell,2);if(mg)mg.textContent=`+${inr(sell-cost,2)}${atMrp?' · at MRP':''}`;
  const big=Math.max(0,...['pu','pmc','pw'].map(k=>num(val(`${k}-${id}`))));const low=R2(sell*(1-big/100));
  if(sell>mrp+0.005)w.push(`Above MRP ${inr(mrp,2)}. Lower the selling %.`);else if(low<cost-0.005&&!val('pl-'+id))w.push(`After ${big} % discount the price ${inr(low,2)} is below purchase ${inr(cost,2)}.`);}
 if(wn)wn.textContent=w.join(' ');}

// ---- 5 · counter: put into stock with the shelf no.
// the 8 brand logos (Sam 4 Dec, the same files as the admin panel's counters): public/brand-*.png
const BLOGO={hero:'brand-hero.png',honda:'brand-honda.png',bajaj:'brand-bajaj.png',tvs:'brand-tvs.png',suzuki:'brand-suzuki.png',royalenfield:'brand-re.png',re:'brand-re.png',enfield:'brand-re.png',yamaha:'brand-yamaha.png',ktm:'brand-ktm.png'};
const blogo=(b,cls='blg')=>{const f=BLOGO[String(b||'').toLowerCase().replace(/[^a-z]/g,'')];return f?`<img class="${cls}" src="${f}" alt="${esc(b)}" title="${esc(b)}">`:'';};
ROUTES.counter={data:()=>api('GET',`/flow/counter?${qs({ctr:CTR?'':UI.ctr||'C1',brand:UI.cb||''})}`),view:d=>{d=d||{ctr:'',brands:[],rows:[]};const can=BOSS||CTR,sec=!!d.section;
 const waitN=d.rows.filter(l=>l.st==='priced').length;
 // a section's item goes into the stock at the Manager's approval (Sam 19 Dec): no shelf box; only a boss may still submit one
 // that waits (the parts list write off)
 const secCell=l=>`<div class="fcell">${l.st==='assigned'?pill('Manager sets the price','orange'):l.wait?pill('Going into the parts list','orange'):BOSS&&l.st==='priced'?`<button class="btn pri" data-act="stk" data-id="${l.id}" data-st="${l.st}" data-n="${esc(l.name)}" data-sec="${esc(d.ctr)}">${ic('check')} Into stock</button>`:lstPill(l.st)}</div>`;
 const row=l=>`<div class="frow ${l.st==='stocked'?'fdone':''}"><div class="fcell fwide"><b>${esc(l.name)}</b><small class="mono">${esc(l.pno)} · ${esc(l.brand)}</small><small>${esc(l.vendor)} ${esc(l.invNo)}</small></div>
  <div class="fcell"><span class="fl">Qty</span><b class="num">${l.qty}</b></div><div class="fcell"><span class="fl">MRP</span>${inr(l.mrp,2)}</div><div class="fcell"><span class="fl">Selling</span>${l.sell?inr(l.sell,2):pill('No price yet','orange')}</div>
  ${l.st==='stocked'?`<div class="fcell"><span class="fl">${sec?'Section':'Shelf'}</span><b>${esc(sec?d.section:l.shelf)}</b></div><div class="fcell">${lstPill('stocked')}<small>${esc(l.skBy||'')}</small></div>`:sec?secCell(l):
  `<label class="fcell"><span class="fl">Shelf no.</span><input class="inp mono" id="sh-${l.id}" value="${esc(l.shelf||l.rack||'')}" placeholder="A-12" autocapitalize="characters"></label><div class="fcell">${can&&l.wait?pill('Waiting for the parts list','orange'):can?`<button class="btn ${l.st==='priced'?'pri':''}" data-act="stk" data-id="${l.id}" data-st="${l.st}" data-n="${esc(l.name)}">${l.st==='priced'?ic('check')+' Submit':ic('lock')+' Submit'}</button>`:lstPill(l.st)}</div>`}</div>`;
 return `${topbar(CTR?`My counter · ${esc(d.ctr)}`:'Counters',sec?`${esc(d.section)} · every ${esc(d.section.replace(/ section$/,'').toLowerCase())} item goes into the stock when the Manager sets its price · no shelf step`:`Stage 5 · Counter · ${esc((d.brands||[]).join(' + '))} · check the item, type the shelf no., submit to stock`,(routeOk('ctradd')?`<button class="btn pri" data-go="ctradd">${ic('plus')} Add inventory</button>`:'')+(CTR?'':`<div class="seg" role="group" aria-label="Counter">${[...Object.keys(FB().counters),...Object.keys(SECS()),...((FB().stores||[]).some(x=>x.id==='ML')?['ML']:[])].map(c=>`<button class="${d.ctr===c?'on':''}" data-act="ctr" data-c="${c}">${c==='ML'?'Moto Lab':SECS()[c]?esc(SECS()[c].replace(/ section$/,'')):c}</button>`).join('')}</div>`))}
 ${(d.brands||[]).some(b=>blogo(b))?`<div class="blg-row${CTR?' blg-mine':''}">${(d.brands||[]).map(b=>blogo(b,'blg-big')).join('')}</div>`:''}
 <div class="row" style="flex-wrap:wrap;gap:6px"><button class="chip ${!UI.cb?'on':''}" data-act="cb" data-b="">All brands</button>${(d.brands||[]).map(b=>`<button class="chip ${UI.cb===b?'on':''}" data-act="cb" data-b="${esc(b)}">${blogo(b,'blg-chip')}${esc(b)}</button>`).join('')}</div>
 ${card(sec?`Items · ${d.rows.filter(l=>l.st==='stocked').length} in stock today`:`Items · ${waitN} ready`,d.rows.map(row).join('')||`<div class="empty">No new items for this ${sec?'section':'counter'}</div>`,'',sec?'in stock at the price approval':'items without a selling price cannot go into stock')}`;}};

// ---- 4 Dec (Flow 4): a part bought outside for a job card goes into stock from its parts request. The admin panel opens this
// page with a one-time key (2 hours). A part already in the list gets only the pieces; a new part gets the brand's Customer /
// Mechanic / Wholesaler discounts of Admin > Settings > Workflow > Brand discounts (locked here). Then the counter sends it to Saniya.
const STK={tok:'',done:null};
ROUTES.stockadd={data:()=>{const t=String(UI.param||'');if(STK.tok!==t){STK.tok=t;STK.done=null;}return /^[0-9a-f]{24}$/.test(t)&&!STK.done?api('GET',`/stk/${t}`):null;},view:d=>{
 const back=`<button type="button" class="btn" data-act="stkback">${ic('back')} Back to the parts request</button>`;
 if(STK.done)return `${topbar('Add to stock','Parts request')}${card(`${ic('check')} In stock`,`<p style="margin:0;font-size:15px"><b>${esc(STK.done.msg)}</b></p>${STK.done.warn?`<div class="demo">${ic('alert')} ${esc(STK.done.warn)}</div>`:''}<div class="row">${back}</div>`)}`;
 if(!d)return `${topbar('Add to stock','Parts request')}${card('This link is old',`<p class="muted" style="margin:0">Open Add to stock again from the parts request.</p><div class="row">${back}</div>`)}`;
 const cell=(l,v)=>`<div class="cell2"><small class="muted">${l}</small><b>${v}</b></div>`;
 const req=card('From the parts request',`<div class="grid" style="grid-template-columns:repeat(auto-fit,minmax(150px,1fr))">${cell('Part',esc(d.name))}${cell('Part no.',`<span class="mono">${esc(d.pno||'—')}</span>`)}${cell('Pieces',d.q)}${cell('Bought from',esc(d.from||'—'))}${cell('Price paid (1 piece)',d.paid!=null?inr(d.paid,2):'—')}${cell('Brand',`${blogo(d.brand,'blg-chip')}${esc(d.brand||'—')}`)}${cell('Counter',esc(d.lab||'—'))}</div>`);
 const head=topbar('Add to stock',`Job card #${esc(d.jc||'—')} · ${esc(d.plate||'')}${d.model?' · '+esc(d.model):''} · ${esc(d.storeName)}`);
 const stop=t=>`${head}${req}${card('Add to stock',`<div class="demo">${t}</div><div class="row">${back}</div>`)}`;
 if(d.st==='stk')return stop(`${esc(d.name)} is added to stock already: send it to Saniya on the parts request.`);
 if(d.st!=='arr')return stop(`${esc(d.name)} does not wait to be added to stock.`);
 if(!d.on)return stop(`Writing into the ${esc(d.storeName)} is off. Add the part there by hand, then tap <b>Added by hand</b> on the parts request.`);
 const p=d.part,dc=p?{du:p.du,dm:p.dm,dw:p.dw}:d.disc||{};
 const locked=`<div class="grid" style="grid-template-columns:repeat(auto-fit,minmax(130px,1fr))">${[['Customer','du'],['Mechanic','dm'],['Wholesaler','dw']].map(([l,k])=>`<label class="field">${l} discount %<input class="inp" value="${esc(String(Number(dc[k]||0)))}" readonly aria-readonly="true" tabindex="-1" style="background:var(--soft,#f2f2f2)"></label>`).join('')}</div>
  <small class="muted">${ic('lock')} ${p?'The part keeps its own discounts.':`Locked: the ${esc(d.brand||'brand')} discounts of Admin › Settings › Workflow (Brand discounts).`}</small>`;
 const form=p?`<div class="between" style="flex-wrap:wrap;gap:8px"><span class="cell2"><b>${esc(p.name)}</b><small class="mono">${esc(p.pno)}${p.brand?' · '+esc(p.brand):''}</small></span>${pill(`In stock ${p.stock}`,p.stock>0?'green':'gray')}</div>
  <small class="muted">MRP ${inr(p.mrp,2)} · GST ${esc(p.gst)}% · rack ${esc(p.rack||'—')}</small>
  <div class="demo">This part is in the parts list already: only the pieces are added. Its prices stay as they are.</div>
  ${field('skq','Pieces into stock *',d.q,{type:'number',num:true})}${locked}`
  :`<div class="demo">A new part: it goes into the ${esc(d.storeName)} with these details.</div>
  <div class="grid" style="grid-template-columns:repeat(auto-fit,minmax(200px,1fr))">${field('skn','Part name *',d.name)}${field('skp','Part no. *',d.pno)}${field('skq','Pieces into stock *',d.q,{type:'number',num:true})}
  ${field('skm','MRP of 1 piece (₹) *','',{num:true,ph:'0.00'})}${field('skg','GST % *','18',{type:'select',opts:(d.gsts||[0,5,12,18,28]).map(g=>[g,g+'%'])})}${field('skc','Price paid for 1 piece (₹) *',d.paid!=null?d.paid:'',{num:true})}${field('skh','HSN','',{ph:'Optional'})}</div>${locked}`;
 return `${head}${req}<form class="card" data-form="stkadd" novalidate style="display:flex;flex-direction:column;gap:12px"><h2 style="font-size:17px;margin:0">${p?'Add the pieces':'Add a new part'}</h2>${form}
  <div class="row" style="flex-wrap:wrap"><button class="btn pri" style="padding:12px 18px">${ic('box')} Add to stock</button>${back}</div><small class="muted">Next: send it to Saniya on the parts request. Only she puts it on the bill.</small></form>`;}};

// ---- Sam 4 Dec 2026 (point 3): a counter's Add inventory. It goes to the Manager first (purchase discount, selling price,
// discounts), then to the counter's own list for the shelf, like an item of a vendor bill (server/flow.js counterAdd).
const CA={part:null,pno:'',name:'',brand:'',qty:'1',mrp:'',gst:18,hsn:'',from:'',note:'',ctr:''};
const caStore=()=>LV().on?(isLive('BS')?'BS':'ML'):'BP';
function keepCa(){if(!document.getElementById('cap'))return;Object.assign(CA,{pno:val('cap'),name:val('can'),brand:val('cab'),qty:val('caq'),mrp:val('cam'),gst:val('cag'),hsn:val('cah'),from:val('caf'),note:val('cano')});if(document.getElementById('cac'))CA.ctr=val('cac');}
ROUTES.ctradd={view:()=>{const p=CA.part;
 return `${topbar('Add inventory',ONLY?`Part, pieces and MRP. Then in New stock · price set the purchase discount and the selling price: it goes into ${esc(STORES()[ONLY]||ONLY)} stock.`:'It goes to the Manager first (purchase discount and selling price), then to your counter list for the shelf.',ONLY?`<button class="btn" data-go="pricing">${ic('tag')} New stock · price</button>`:`<button class="btn" data-go="counter">${ic('back')} ${CTR?'My counter':'Counters'}</button>`)}
 <form class="card" data-form="ctradd" novalidate style="display:flex;flex-direction:column;gap:14px">
  <div class="row" style="flex-wrap:wrap;gap:10px"><button type="button" class="btn" data-act="ca-pick">${ic('search')} ${p?'Another part from the list':'Pick the part from the list'}</button>${p?`<span class="cell2"><b>${esc(p.name)}</b><small><span class="mono">${esc(p.pno)}</span> · stock ${esc(p.stock)} · MRP ${inr(p.mrp,2)}${p.rack?` · rack ${esc(p.rack)}`:''}</small></span><button type="button" class="btn sm" data-act="ca-clear">${ic('x')} A new part instead</button>`:'<small class="muted">Not in the list? Type the new part below.</small>'}</div>
  ${grid(180,[field('cap','Part no. *',CA.pno),field('can','Part name *',CA.name),field('cab','Brand',CA.brand,{list:'dlbr2'}),field('caq','Pieces *',CA.qty,{num:1}),field('cam','MRP of 1 piece (₹) *',CA.mrp,{num:1}),field('cag','GST %',String(CA.gst),{type:'select',opts:S.lists.gst.map(g=>[g,g+' %'])}),field('cah','HSN',CA.hsn),field('caf','From where',CA.from,{ph:'Shop or person'}),...(CTR||ONLY?[]:[field('cac','Counter *',CA.ctr,{type:'select',opts:[['','Pick the counter'],...Object.keys(FB().counters).map(c=>[c,ctrLabel(c)])]})])].join(''))}
  ${field('cano','Note',CA.note,{ph:'Anything the Manager should know'})}
  <datalist id="dlbr2">${FB().brands.map(b=>`<option value="${esc(b)}">`).join('')}</datalist>
  <div class="row" style="flex-wrap:wrap"><button class="btn pri" style="padding:12px 18px">${ic('check')} ${ONLY?'Add to New stock':'Send to the Manager'}</button><small class="muted">${ONLY?'No price here: you set it next in New stock · price.':'No price here: the Manager sets the purchase discount and the selling price.'}</small></div></form>`;}};

// ---- Sam 8 Dec 10:39 PM IST ("वैसा ही ऐड इन्वेंटरी स्टेप चाहिए"): The Moto Lab's Add inventory, the old Moto Lab app's way
// (server/mladd.js). First the part / serial number check (a part the list has gets Add stock), then the old form with its own
// fields and words, straight into The Moto Lab parts list
const MLA=()=>ONLY==='ML';
const MLROLE=OWNER||(ROLE==='manager'&&ONLY==='ML'),MLED=()=>UI.store==='ML'&&MLROLE;   // who may Edit Product of a Moto Lab part (server: mladd.who)
const MA={q:'',rows:null,f:{tax:'18'},img:null,imgName:'',st:'',disc:{},pend:null,auto:{},pdOn:false};
const MAF=[['mln','name'],['mld','descr'],['mlb','brand'],['mlm','model'],['mlmrp','mrp'],['mlcp','cp'],['mltax','tax'],['mlrack','rack'],['mldu','du'],['mldw','dw'],['mldm','dm'],['mlst','stock'],['mlal','alert'],['mlbat','batch'],['mlsn','sn'],['mlbar','bar'],['mlhsn','hsn'],['mlbuy','buy'],['mlpd','pd']];
function keepMa(){if(!document.getElementById('mln'))return;for(const [id,k] of MAF)MA.f[k]=val(id);const q=document.getElementById('mlq');if(q)MA.q=q.value.trim();}
const n0=v=>v==null||v===''?'':String(Math.round(Number(v)*100)/100);
function mlMarginHtml(f){const mrp=num(f.mrp),cp=num(f.cp),st=num(f.stock),buy=num(f.buy);
 if(!(mrp>0&&cp>0))return '<small class="muted">Type the MRP and the Net Cost Price to see the margin.</small>';
 if(cp>mrp)return '<small class="mllow">The Net Cost Price is more than the MRP: a bill cannot be above the MRP.</small>';
 const off=mrp-cp,mg=buy>0?cp-buy:null,pc=mg!=null?mg/cp*100:null;
 const t=(l,v,n)=>`<div class="mlt"><span class="l">${l}</span><b>${v}</b>${n?`<small>${n}</small>`:''}</div>`;
 return `<div class="mlts">${t('MRP − Net Cost (1 piece)',inr(off,2),`${(off/mrp*100).toFixed(1)} % below the MRP`)}${t('Margin (1 piece)',mg==null?'—':inr(mg,2),mg==null?'Type your buying price':`<span class="${pc>=20?'mlgood':'mllow'}">${pc.toFixed(1)} %</span> of the Net Cost Price`)}${st>0?t(`Total MRP value · ${st} pcs`,inr(mrp*st)):''}${st>0?t(`At Net Cost Price · ${st} pcs`,inr(cp*st)):''}${st>0&&mg!=null?t(`Total margin · ${st} pcs`,inr(mg*st)):''}</div>`;}
function mlMargin(){keepMa();const el=document.getElementById('mlmarv');if(el)el.innerHTML=mlMarginHtml(MA.f);}
function mlAddView(d){const st=d||{},f=MA.f,r=MA.rows,on=!!st.on,nm=esc(st.name||'The Moto Lab parts list');MA.st='ML';
 const gs=(st.gst||S.lists.gst).map(String);if(f.tax&&!gs.includes(String(f.tax)))f.tax='18';
 const hit=p=>`<div class="mlhit"><div class="cell2"><b>${esc(p.name)} ${p.exact?pill('Exists','green'):''}</b><small><span class="mono">${esc(p.pno)}</span>${p.brand?' · '+esc(p.brand):''}${p.model?' · '+esc(p.model):''} · MRP ${inr(p.mrp,2)} · Net ${inr(p.sell,2)}${p.rack?' · rack '+esc(p.rack):''}</small></div><span class="row" style="flex-wrap:wrap">${stockPill(p)}<button type="button" class="btn sm pri" data-act="ml-stk" data-id="${p.id}" ${on?'':'disabled'}>${ic('plus')} Add stock</button><button type="button" class="btn sm" data-act="ml-copy" data-id="${p.id}">Copy to the form</button></span></div>`;
 const brands=[...new Set(S.lists.brands.filter(b=>b.store==='ML').map(b=>b.brand))],racks=[...new Set(S.lists.racks.filter(b=>b.store==='ML').map(b=>b.rack))];
 return `${topbar('Add Inventory or Stocks',`Straight into ${nm}, the way the old Moto Lab app added it. Check the part first, so it is not added twice.`,`${ADDINV.length>1?storeSeg():''}<button class="btn" data-go="parts">${ic('box')} Parts list</button>`)}
 ${on?'':`<div class="livebar bad" role="status">${ic('alert')}<span class="cell2"><b>Adding into ${nm} is off now</b><small>${st.ready?'The owner switches it on in Settings > Purchase bills into the parts list.':'The stock login is not set on the server yet.'} Nothing can be saved from this page till then.</small></span></div>`}
 <section class="card"><div class="card-h"><h2>Check Part / Serial Number First<span class="sub">so a part is not added twice</span></h2></div>
  <form class="row" data-form="mlfind" novalidate style="flex-wrap:wrap;margin-top:12px"><input class="inp" id="mlq" value="${esc(MA.q)}" placeholder="Serial number, bar code or name" style="flex:1;min-width:220px" autocomplete="off" aria-label="Serial number, bar code or name"><button class="btn pri">${ic('search')} Check</button></form>
  ${r==null?'':r.length?`<div class="mlhits">${r.map(hit).join('')}</div><small class="muted" style="display:block;margin-top:8px">${r.some(p=>p.exact)?'This part is in the list: use Add stock, not a new product.':'Not the same part? Then add it as a new product below.'}</small>`:`<div class="demo" style="margin-top:12px">Not in ${nm}. Add it as a new product below.</div>`}
 </section>
 <form class="card" data-form="mladd" novalidate><div class="card-h" style="margin-bottom:14px"><h2>New product</h2></div>
  <div class="mlgrid"><div class="mlcol">${field('mln','Product Name *',f.name)}${field('mld','Description *',f.descr)}${field('mlb','Brand *',f.brand,{list:'mlbrl'})}${field('mlm','Model *',f.model)}${field('mlmrp','Maximum Retail Price (MRP) *',f.mrp,{num:1})}${field('mlcp','Net Cost Price *',f.cp,{num:1})}<small class="muted mlhint">The Moto Lab bills at the Net Cost Price.</small>
   <div class="mlmar"><b>Margin</b>${field('mlbuy','Your buying price of 1 piece (₹) · only for this margin, not saved',f.buy,{num:1})}<div id="mlmarv">${mlMarginHtml(f)}</div></div>
   ${field('mltax','Tax Rate (%) *',f.tax,{type:'select',opts:gs.map(g=>[g,g+' %'])})}${field('mlrack','Rack Number *',f.rack,{list:'mlrkl'})}</div>
  <div class="mlcol">${field('mldu','Discount % for User',f.du,{num:1})}${field('mldw','Discount % for Wholeseller',f.dw,{num:1})}${field('mldm','Discount % for Mechanic',f.dm,{num:1})}${field('mlst','Stock *',f.stock,{num:1})}${field('mlal','Stock Alert',f.alert,{num:1})}${field('mlbat','Batch Number',f.batch)}${field('mlsn','Serial Number',f.sn)}${field('mlbar','Bar Code',f.bar)}${field('mlhsn','HSN Code',f.hsn,{num:1})}
   <div class="field">Upload Image${MA.img?`<span class="row"><img class="mlimg" src="${MA.img}" alt="The photo picked"><small class="muted">${esc(MA.imgName)}</small><button type="button" class="btn sm" data-act="ml-img-x">${ic('x')} Remove</button></span>`:`<input class="inp" type="file" id="mlimg" data-act="ml-img" accept="image/jpeg,image/png,image/webp" aria-label="Upload Image">`}</div></div></div>
  <datalist id="mlbrl">${brands.map(b=>`<option value="${esc(b)}">`).join('')}</datalist><datalist id="mlrkl">${racks.map(b=>`<option value="${esc(b)}">`).join('')}</datalist>
  <div class="row" style="flex-wrap:wrap;margin-top:16px"><button class="btn pri" style="padding:12px 18px" ${on?'':'disabled'}>${ic('plus')} Add Product</button><small class="muted">It goes into ${nm} at once, with your name in the stock log.</small></div></form>`;}
function mlStkModal(){const p=OV.p,bs=p.store==='BS',gs=S.lists.gst.map(String),tx=String(p.tax);
 const opts=(gs.includes(tx)?[]:[[tx,`${tx} % (now)`]]).concat(gs.map(g=>[g,g+' %']));
 const L=bs?{mrp:'MRP',cp:'Net Cost Price (purchase)',tax:'GST %',du:'Customer discount %',dw:'Wholesaler discount %',dm:'Mechanic discount %',al:'Alert at'}:{mrp:'Maximum Retail Price (MRP)',cp:'Net Cost Price',tax:'Tax Rate (%)',du:'Discount % for User',dw:'Discount % for Wholeseller',dm:'Discount % for Mechanic',al:'Stock Alert'};
 return modal(`Add stock · ${esc(p.name)}`,`<span class="muted"><span class="mono">${esc(p.sn||p.bar||p.pno)}</span>${p.brand?' · '+esc(p.brand):''}${p.model?' · '+esc(p.model):''} · stock now <b>${esc(p.stock||'0')}</b>${p.rack?' · rack '+esc(p.rack):''}</span>
  ${field('msq','Pieces that came in *','',{num:1,ph:'0'})}<b style="font-size:13px">Change below only what changed</b>
  ${grid(170,[field('msmrp',L.mrp,OV.init.msmrp,{num:1}),...(p.cp!==undefined?[field('mscp',L.cp,OV.init.mscp,{num:1})]:[]),field('mstax',L.tax,OV.init.mstax,{type:'select',opts}),field('msrack','Rack Number',OV.init.msrack),field('msdu',L.du,OV.init.msdu,{num:1}),...(bs?[field('msdm',L.dm,OV.init.msdm,{num:1}),field('msdw',L.dw,OV.init.msdw,{num:1})]:[field('msdw',L.dw,OV.init.msdw,{num:1}),field('msdm',L.dm,OV.init.msdm,{num:1})]),field('msal',L.al,OV.init.msal,{num:1}),field('mshsn','HSN Code',OV.init.mshsn,{num:1})].join(''))}
  <button class="btn pri" style="padding:12px">${ic('plus')} Add stock</button>`,'mlstk',true);}
async function mlOpenStk(id){const d=await api('GET',`/mladd/part/${id}`);if(!d)return;const p=d.part;
 OV={t:'mlstk',p,init:{msmrp:n0(p.mrp),mscp:n0(p.cp),mstax:String(p.tax),msrack:p.rack||'',msdu:n0(p.du),msdw:n0(p.dw),msdm:n0(p.dm),msal:String(p.alert||0),mshsn:p.hsn||''}};render();
 const q=document.getElementById('msq');if(q)q.focus();}
async function mlImg(t){const f=t.files&&t.files[0];if(!f)return;keepMa();
 if(!/^image\/(jpeg|png|webp)$/.test(f.type)){toast('Pick a JPG, PNG or WEBP photo');t.value='';return;}
 if(f.size>20*1024*1024){toast(`${f.name} is bigger than 20 MB`);t.value='';return;}
 MA.img=await fileData(f);MA.imgName=f.name;render();}
async function mlSubmit(f){const bs=MA.st==='BS';
 if(f==='mlfind'){keepMa();const q=MA.q;if(q.length<2){toast(`Type the ${bs?'part no.':'serial number'}, bar code or name (2 letters or more)`);return true;}
  const d=await api('GET',`/mladd/find?${qs({q,store:MA.st||''})}`);if(!d)return true;MA.rows=d.rows;MA.pend=d.pend||[];if(!d.rows.length&&!MA.f.sn&&!/\s/.test(q))MA.f.sn=q;render();return true;}
 if(f==='mladd'){keepMa();const x=MA.f,pct=v=>v!==''&&!(num(v)>=0&&num(v)<=100),whole=v=>/^\d+$/.test(String(v).trim());
  const bad=bs&&!x.sn?['mlsn','Type the Part No.']:!x.name?['mln','Type the Product Name']:!bs&&!x.descr?['mld','Type the Description']:!x.brand?['mlb','Type the Brand']:!bs&&!x.model?['mlm','Type the Model']:!(num(x.mrp)>0)?['mlmrp','Type the MRP of one piece']:!(num(x.cp)>0)?['mlcp',bs?'Type the Net Cost Price: the purchase price of 1 piece, with GST':'Type the Net Cost Price of one piece']:num(x.cp)>num(x.mrp)?['mlcp','The Net Cost Price cannot be more than the MRP']:!x.rack?['mlrack','Type the Rack Number']:pct(x.du)?['mldu',bs?'Customer discount %: 0 to 100':'Discount % for User: 0 to 100']:pct(x.dw)?['mldw',bs?'Wholesaler discount %: 0 to 100':'Discount % for Wholeseller: 0 to 100']:pct(x.dm)?['mldm',bs?'Mechanic discount %: 0 to 100':'Discount % for Mechanic: 0 to 100']:!whole(x.stock)?['mlst','Type the Stock: whole pieces, 0 or more']:x.alert!==''&&!whole(x.alert)?['mlal','Stock Alert: a whole number']:null;
  if(bad){toast(bad[1]);const el=document.getElementById(bad[0]);if(el)el.focus();return true;}
  if(!bs&&!x.sn&&!x.bar&&!confirmBox('No Serial Number and no Bar Code: this part cannot be found by a number or scanned. Add it anyway?'))return true;
  let body={name:x.name,descr:x.descr,brand:x.brand,model:x.model,mrp:x.mrp,cp:x.cp,tax:x.tax,rack:x.rack,du:x.du,dw:x.dw,dm:x.dm,stock:x.stock,alert:x.alert,batch:x.batch,sn:x.sn,bar:x.bar,hsn:x.hsn,store:MA.st||''};
  let d=await api('POST','/mladd/new',body);
  if(!d&&LASTERR&&Array.isArray(LASTERR.dup)&&LASTERR.dup.length){const o=LASTERR.dup[0];
   if(!confirmBox(`${o.name} (${o.pno}) is in the parts list already, stock ${o.stock}.\n\nOK = add a NEW product anyway\nCancel = add stock to that part instead`)){await mlOpenStk(o.id);return true;}
   body={...body,anyway:true};d=await api('POST','/mladd/new',body);}
  // Sam 19 Dec: the pieces of a vendor bill that waits for the manager go in with that bill (not counted twice)
  if(!d&&LASTERR&&Array.isArray(LASTERR.pend)&&LASTERR.pend.length){const o=LASTERR.pend[0],m=`${x.sn} is on vendor bill ${o.bill} (${o.vendor||'vendor'}, ${o.qty} pcs) that waits for the manager. Its pieces go into stock when the manager says Done on that bill.`;
   if(confirmBox(`${m}\n\nOK = add the part now with stock 0 (that bill adds its pieces)\nCancel = more choices`))body={...body,stock:'0'};
   else if(confirmBox(`Add the part WITH your ${x.stock} pieces too? Only if these are NOT the pieces of ${o.bill}.\n\nOK = add with ${x.stock} pieces\nCancel = do not add now`))body={...body,pendOk:true};
   else return true;
   d=await api('POST','/mladd/new',body);}
  if(!d)return true;
  let ph='';if(MA.img&&d.id){const r=await api('POST',`/parts/${d.id}/photos`,{data:MA.img});ph=r?' Photo added.':' The photo did not go up: add it on the part page.';}
  toast(d.msg+ph);MA.f={tax:x.tax};MA.img=null;MA.imgName='';MA.rows=null;MA.pend=null;MA.q='';MA.auto={};MA.pdOn=false;await refreshState();if(bs)await load();else render();window.scrollTo(0,0);return true;}
 if(f==='mlstk'){if(!OV||OV.t!=='mlstk')return true;const p=OV.p,q=val('msq'),b={qty:q===''?'0':q};
  if(q!==''&&!/^\d+$/.test(q)){toast('Pieces: a whole number');document.getElementById('msq').focus();return true;}
  const K={msmrp:'mrp',mscp:'cp',mstax:'tax',msrack:'rack',msdu:'du',msdw:'dw',msdm:'dm',msal:'alert',mshsn:'hsn'};
  for(const [id,k] of Object.entries(K)){if(!document.getElementById(id))continue;const v=val(id);if(v!==String(OV.init[id]))b[k]=v;}
  if(!(num(b.qty)>0)&&Object.keys(b).length===1){toast('Type the pieces that came in');document.getElementById('msq').focus();return true;}
  const d=await api('POST',`/mladd/stock/${p.id}`,b);if(!d)return true;toast(d.msg);OV=null;
  if(MA.q){const r=await api('GET',`/mladd/find?${qs({q:MA.q,store:MA.st||''})}`);if(r){MA.rows=r.rows;MA.pend=r.pend||[];}}await refreshState();if(UI.route==='ctradd'){if(bs)await load();else render();}else await load();return true;}
 return false;}
async function mlCopy(id){const d=await api('GET',`/mladd/part/${id}`);if(!d)return;const p=d.part,gs=S.lists.gst.map(String);
 Object.assign(MA.f,{name:p.name,descr:p.descr,brand:p.brand,model:p.model,mrp:n0(p.mrp),cp:n0(p.cp),pd:'',rack:p.rack,du:n0(p.du),dw:n0(p.dw),dm:n0(p.dm),alert:String(p.alert||''),batch:p.batch,sn:p.sn,bar:p.bar,hsn:p.hsn,stock:''},gs.includes(String(p.tax))?{tax:String(p.tax)}:{});
 render();toast('Filled from the part. Change what is different, then press Add Product.');const el=document.getElementById('mln');if(el)el.scrollIntoView({behavior:'smooth',block:'center'});}
// ---- Sam 19 Dec 2026, 1:44 + 1:46 PM IST ("सानिया के पोर्टल में ऐड इन्वेंटरी का ऑप्शन चाहिए ... पूरा का पूरा फुल पार्ट वही ऐड कर सकती है
// ... अगर कोई ब्रांड है तो ऑटोमेटिकली उसका डिस्काउंट आ जाएगा ... वो गणेश को दिखेगा कि सानिया ने ऐड किया है ये पार्ट"): Bike Surgeon's
// Add inventory, the old inventory's way, for Saniya, the manager and the owner (server/mladd.js). The Part No. is a must (a vendor
// bill of the part finds it later: stock added to it, no second part), the brand's Customer / Mechanic / Wholesaler % fill in by
// themselves, the purchase discount % fills the Net Cost Price, and the parts added here lately show who added them
const ADDV=()=>ADDINV.length>0&&!CTR;
const addStore=()=>ADDINV.includes(UI.store)?UI.store:(ADDINV[0]||'');
const bkeyC=s=>String(s||'').toLowerCase().replace(/[^a-z]/g,'');
const bsDiscOf=(m,b)=>{const k=Object.keys(m||{}).find(x=>bkeyC(x)&&bkeyC(x)===bkeyC(b));const d=k&&m[k];return d?{k,du:+d.du||0,dm:+d.dm||0,dw:+d.dw||0}:null;};
function bsDiscNote(f){const b=String(f.brand||'').trim();if(!b)return '<small class="muted">Type the brand: its Customer, Mechanic and Wholesaler % fill in by themselves when they are set in Brand discounts.</small>';
 const d=bsDiscOf(MA.disc,b);return d?`<small class="muted">Brand discounts of <b>${esc(d.k)}</b>: Customer ${d.du} % · Mechanic ${d.dm} % · Wholesaler ${d.dw} %. Change a box only if this part is different.</small>`:`<small class="muted">No brand discount is set for ${esc(b)}: type the % (an empty box is 0).</small>`;}
function bsWarnHtml(f){const mrp=num(f.mrp),cp=num(f.cp);if(!(mrp>0&&cp>0))return '';if(cp>mrp)return '<small class="mllow">The Net Cost Price is more than the MRP.</small>';
 return [['Customer',f.du],['Mechanic',f.dm],['Wholesaler',f.dw]].map(([l,v])=>{const p=num(v),pr=Math.round(mrp*(1-p/100)*100)/100;return p>0&&pr<cp?`<small class="mllow">After ${p} % ${l} discount the price ${inr(pr,2)} is below the Net Cost Price ${inr(cp,2)}.</small>`:'';}).join('');}
const r2c=v=>String(Math.round(v*100)/100);
function bsLive(t){keepMa();const f=MA.f,id=t.id,set=(el,v,k)=>{const e=document.getElementById(el);if(e){e.value=v;f[k]=v;}};
 if(id==='mlb'){const d=bsDiscOf(MA.disc,f.brand),a=MA.auto||{};for(const [k,el] of [['du','mldu'],['dm','mldm'],['dw','mldw']]){const cur=String(f[k]||'').trim();if(cur===''||(a[k]!=null&&cur===String(a[k])))set(el,d?String(d[k]):'',k);}MA.auto=d?{du:d.du,dm:d.dm,dw:d.dw}:{};}
 const mrp=num(f.mrp),cp=num(f.cp),pd=num(f.pd),pdTxt=()=>mrp>0&&cp>0&&cp<=mrp?r2c((1-cp/mrp)*100):'';
 if(id==='mlpd'){MA.pdOn=f.pd!=='';if(mrp>0&&f.pd!==''&&pd>=0&&pd<100)set('mlcp',r2c(mrp*(1-pd/100)),'cp');}
 else if(id==='mlcp'){MA.pdOn=false;set('mlpd',pdTxt(),'pd');}
 else if(id==='mlmrp'){if(MA.pdOn&&f.pd!==''&&mrp>0&&pd>=0&&pd<100)set('mlcp',r2c(mrp*(1-pd/100)),'cp');else set('mlpd',pdTxt(),'pd');}
 const n=document.getElementById('mlbdn');if(n)n.innerHTML=bsDiscNote(f);const w=document.getElementById('mlwarn');if(w)w.innerHTML=bsWarnHtml(MA.f);}
function bsAddView(d){const st=d||{},f=MA.f,r=MA.rows,on=!!st.on,nm=esc(st.name||'Bike Surgeon parts list');MA.st='BS';MA.disc=st.disc||{};
 const gs=(st.gst||S.lists.gst).map(String);if(!f.tax||!gs.includes(String(f.tax)))f.tax='18';
 const hit=p=>`<div class="mlhit"><div class="cell2"><b>${esc(p.name)} ${p.exact?pill('Exists','green'):''}</b><small><span class="mono">${esc(p.pno)}</span>${p.brand?' · '+esc(p.brand):''}${p.model?' · '+esc(p.model):''} · MRP ${inr(p.mrp,2)}${p.sell!=null?` · cost ${inr(p.sell,2)}`:''}${p.rack?' · rack '+esc(p.rack):''}</small></div><span class="row" style="flex-wrap:wrap">${stockPill(p)}<button type="button" class="btn sm pri" data-act="ml-stk" data-id="${p.id}" ${on?'':'disabled'}>${ic('plus')} Add stock</button><button type="button" class="btn sm" data-act="ml-copy" data-id="${p.id}">Copy to the form</button></span></div>`;
 const pend=(MA.pend||[]).length?`<div class="demo" style="margin-top:12px">On a vendor bill that waits for the manager: ${MA.pend.map(x=>`<b class="mono">${esc(x.bill)}</b> · ${esc(x.vendor||'vendor')} · ${x.qty} pcs`).join(', ')}. Its pieces go into stock when the manager says Done on that bill: do not add them again here.</div>`:'';
 const brands=[...new Set([...S.lists.brands.filter(b=>b.store==='BS').map(b=>b.brand),...Object.keys(MA.disc).map(b=>b.toUpperCase())])].sort(),racks=[...new Set(S.lists.racks.filter(b=>b.store==='BS').map(b=>b.rack))];
 const rec=st.recent||[],row=a=>`<tr${a.part?` class="click" data-act="part" data-id="${a.part}"`:''}><td><b>${esc(a.name)}</b><br><small class="mono muted">${esc(a.pno)}${a.brand?' · '+esc(a.brand):''}</small></td><td>${a.kind==='new'?pill('New part','yel'):pill('Stock added','green')}</td><td class="num">${a.kind==='new'?a.q:'+'+a.q}</td><td>${esc(a.rack||'—')}</td><td><b>${esc(a.who||'—')}</b><br><small class="muted">${esc(dmy(a.at))}</small></td></tr>`;
 return `${topbar('Add Inventory or Stocks',`Straight into ${nm}, the way the old inventory added it. Check the part no. first, so it is not added twice.`,`${ADDINV.length>1?storeSeg():''}<button class="btn" data-go="parts">${ic('box')} Parts list</button>`)}
 ${on?'':`<div class="livebar bad" role="status">${ic('alert')}<span class="cell2"><b>Adding into ${nm} is off now</b><small>${st.ready?'The owner switches it on in Settings > Purchase bills into the parts list.':'The stock login is not set on the server yet.'} Nothing can be saved from this page till then.</small></span></div>`}
 <section class="card"><div class="card-h"><h2>Check Part No. First<span class="sub">so a part is not added twice</span></h2></div>
  <form class="row" data-form="mlfind" novalidate style="flex-wrap:wrap;margin-top:12px"><input class="inp" id="mlq" value="${esc(MA.q)}" placeholder="Part no., bar code or name" style="flex:1;min-width:220px" autocomplete="off" aria-label="Part no., bar code or name"><button class="btn pri">${ic('search')} Check</button></form>
  ${r==null?'':r.length?`<div class="mlhits">${r.map(hit).join('')}</div><small class="muted" style="display:block;margin-top:8px">${r.some(p=>p.exact)?'This part is in the list: use Add stock, not a new product.':'Not the same part? Then add it as a new product below.'}</small>`:`<div class="demo" style="margin-top:12px">Not in ${nm}. Add it as a new product below.</div>`}${pend}
 </section>
 <form class="card" data-form="mladd" novalidate><div class="card-h" style="margin-bottom:14px"><h2>New product</h2></div>
  <div class="mlgrid"><div class="mlcol">${field('mlsn','Part No. (Serial Number) *',f.sn,{ph:'As on the box or the bill'})}${field('mln','Product Name *',f.name)}${field('mld','Description',f.descr,{ph:'Same as the name when empty'})}${field('mlb','Brand *',f.brand,{list:'mlbrl'})}${field('mlm','Model',f.model,{ph:'Bike model (optional)'})}${field('mlmrp','Maximum Retail Price (MRP) *',f.mrp,{num:1})}
   ${grid(150,[field('mlpd','Purchase discount %',f.pd,{num:1,ph:'Off the MRP'}),field('mlcp','Net Cost Price *',f.cp,{num:1})].join(''))}<small class="muted mlhint">Net Cost Price = the purchase price of 1 piece, with GST. The purchase discount % fills it from the MRP.</small>
   ${field('mltax','GST % *',f.tax,{type:'select',opts:gs.map(g=>[g,g+' %'])})}${field('mlrack','Rack Number *',f.rack,{list:'mlrkl'})}</div>
  <div class="mlcol">${field('mldu','Customer discount %',f.du,{num:1})}${field('mldm','Mechanic discount %',f.dm,{num:1})}${field('mldw','Wholesaler discount %',f.dw,{num:1})}<div id="mlbdn">${bsDiscNote(f)}</div><div id="mlwarn" style="display:flex;flex-direction:column;gap:4px">${bsWarnHtml(f)}</div>${field('mlst','Stock *',f.stock,{num:1})}${field('mlal','Stock Alert',f.alert,{num:1})}${field('mlbat','Batch Number',f.batch)}${field('mlbar','Bar Code',f.bar)}${field('mlhsn','HSN Code',f.hsn,{num:1})}
   <div class="field">Upload Image${MA.img?`<span class="row"><img class="mlimg" src="${MA.img}" alt="The photo picked"><small class="muted">${esc(MA.imgName)}</small><button type="button" class="btn sm" data-act="ml-img-x">${ic('x')} Remove</button></span>`:`<input class="inp" type="file" id="mlimg" data-act="ml-img" accept="image/jpeg,image/png,image/webp" aria-label="Upload Image">`}</div></div></div>
  <datalist id="mlbrl">${brands.map(b=>`<option value="${esc(b)}">`).join('')}</datalist><datalist id="mlrkl">${racks.map(b=>`<option value="${esc(b)}">`).join('')}</datalist>
  <div class="row" style="flex-wrap:wrap;margin-top:16px"><button class="btn pri" style="padding:12px 18px" ${on?'':'disabled'}>${ic('plus')} Add Product</button><small class="muted">It goes into ${nm} at once, with your name in the stock log${BOSS?'':'. The manager sees it'}.</small></div></form>
 <section class="card"><div class="card-h"><h2>Added here<span class="sub">last 30 days · who added it</span></h2></div>${table(['Part','What','Pieces','Rack','By · when'],rec.map(row),'Nothing added here in the last 30 days.')}</section>`;}
const ctrAddView=ROUTES.ctradd.view;
ROUTES.ctradd={data:()=>ADDV()?api('GET',`/mladd/status?${qs({store:addStore()})}`):null,view:d=>ADDV()?((d&&d.store==='ML')||MLA()?mlAddView(d):bsAddView(d)):ctrAddView(d)};

// ---- Sam 8 Dec 11:14 PM IST ("सारे प्रोडक्ट एडिट ऑप्शन ... पार्ट लिस्ट में अगर मैं डबल क्लिक करता हूँ तो एडिट होना चाहिए"): Edit Product of a
// Moto Lab part (server/mladd.js edit): every box of the old app's edit page, the stock too (the counted number). Double-click a
// part in the Parts list, its Edit button, Edit product on its page, or from The Moto Lab panel's Stock page
const MEF=[['men','name'],['med','descr'],['meb','brand'],['mem','model'],['memrp','mrp'],['mecp','cp'],['metax','tax'],['merack','rack'],['medu','du'],['medw','dw'],['medm','dm'],['mest','stock'],['meal','alert'],['mebat','batch'],['mesn','sn'],['mebar','bar'],['mehsn','hsn']];
function keepMe(){if(!OV||OV.t!=='mledit')return;for(const [id,k] of MEF){const el=document.getElementById(id);if(el)OV.v[k]=el.value.trim();}}
function mlEditModal(){const p=OV.p,v=OV.v,gs=S.lists.gst.map(String),tx=String(v.tax);
 const opts=(gs.includes(tx)?[]:[[tx,`${tx} % (now)`]]).concat(gs.map(g=>[g,g+' %']));
 const brands=[...new Set(S.lists.brands.filter(b=>b.store==='ML').map(b=>b.brand))],racks=[...new Set(S.lists.racks.filter(b=>b.store==='ML').map(b=>b.rack))];
 return modal(`Edit Product · ${esc(p.name)}`,`<span class="muted"><span class="mono">${esc(p.sn||p.bar||p.pno)}</span> · ${esc(STORES().ML||'The Moto Lab')} · stock now <b>${esc(p.stock||'0')}</b>${p.rack?' · rack '+esc(p.rack):''}</span>
 <div class="mlgrid"><div class="mlcol">${field('men','Product Name *',v.name)}${field('med','Description *',v.descr)}${field('meb','Brand *',v.brand,{list:'mebrl'})}${field('mem','Model *',v.model)}${field('memrp','Maximum Retail Price (MRP) *',v.mrp,{num:1})}${field('mecp','Net Cost Price *',v.cp,{num:1})}<small class="muted mlhint">The Moto Lab bills at the Net Cost Price.</small>${field('metax','Tax Rate (%) *',v.tax,{type:'select',opts})}${field('merack','Rack Number *',v.rack,{list:'merkl'})}</div>
 <div class="mlcol">${field('medu','Discount % for User',v.du,{num:1})}${field('medw','Discount % for Wholeseller',v.dw,{num:1})}${field('medm','Discount % for Mechanic',v.dm,{num:1})}${field('mest','Stock *',v.stock,{num:1})}<small class="muted mlhint">The pieces on the rack now. For new pieces that came in, use Add stock.</small>${field('meal','Stock Alert',v.alert,{num:1})}${field('mebat','Batch Number',v.batch)}${field('mesn','Serial Number',v.sn)}${field('mebar','Bar Code',v.bar)}${field('mehsn','HSN Code',v.hsn,{num:1})}</div></div>
 <datalist id="mebrl">${brands.map(b=>`<option value="${esc(b)}">`).join('')}</datalist><datalist id="merkl">${racks.map(b=>`<option value="${esc(b)}">`).join('')}</datalist>
 <div class="row" style="flex-wrap:wrap"><button class="btn pri" style="padding:12px 18px">${ic('check')} Update Product</button><button type="button" class="btn" data-act="ml-stk" data-id="${p.id}">${ic('plus')} Add stock</button>${UI.route==='part'?'':`<button type="button" class="btn" data-act="ml-page" data-id="${p.id}">${ic('box')} Part page</button>`}<small class="muted">Only what you change is saved, with your name in the stock log.</small></div>`,'mledit',true);}
async function mlOpenEdit(id,prod){const d=await api('GET',prod?`/mladd/prod/${encodeURIComponent(prod)}`:`/mladd/part/${id}`);if(!d)return;const p=d.part;
 const v={name:p.name||'',descr:p.descr||'',brand:p.brand||'',model:p.model||'',mrp:n0(p.mrp),cp:n0(p.cp),tax:String(p.tax),rack:p.rack||'',du:n0(p.du),dw:n0(p.dw),dm:n0(p.dm),stock:p.stock||'',alert:String(p.alert||0),batch:p.batch||'',sn:p.sn||'',bar:p.bar||'',hsn:p.hsn||''};
 OV={t:'mledit',p,v,init:{...v}};render();const el=document.getElementById('men');if(el)el.focus();}
async function mlEditSave(){if(!OV||OV.t!=='mledit')return;keepMe();const p=OV.p,x=OV.v,I0=OV.init,pct=v=>v!==''&&!(num(v)>=0&&num(v)<=100);
 const bad=!x.name?['men','Type the Product Name']:!x.descr&&I0.descr?['med','Type the Description']:!x.brand&&I0.brand?['meb','Type the Brand']:!x.model&&I0.model?['mem','Type the Model']
  :!(num(x.mrp)>0)?['memrp','Type the MRP of one piece']:!(num(x.cp)>0)?['mecp','Type the Net Cost Price of one piece']:num(x.cp)>num(x.mrp)?['mecp','The Net Cost Price cannot be more than the MRP']
  :!x.rack&&I0.rack?['merack','Type the Rack Number']:pct(x.du)?['medu','Discount % for User: 0 to 100']:pct(x.dw)?['medw','Discount % for Wholeseller: 0 to 100']:pct(x.dm)?['medm','Discount % for Mechanic: 0 to 100']
  :(x.stock===''&&I0.stock!=='')||(x.stock!==''&&!/^\d+$/.test(x.stock))?['mest','Stock: whole pieces, 0 or more']:x.alert!==''&&!/^\d+$/.test(x.alert)?['meal','Stock Alert: a whole number, 0 or more']:null;
 if(bad){toast(bad[1]);const el=document.getElementById(bad[0]);if(el)el.focus();return;}
 const b={was:p.stock};let n=0;for(const [,k] of MEF){if(String(x[k])!==String(I0[k])){b[k]=x[k];n++;}}
 if(!n){toast('Nothing changed');return;}
 if(b.stock!=null&&!confirmBox(`Set the stock of ${p.name} from ${p.stock||'0'} to ${b.stock}?`))return;
 let d=await api('POST',`/mladd/edit/${p.id}`,b);
 if(!d&&LASTERR&&Array.isArray(LASTERR.dup)&&LASTERR.dup.length){const o=LASTERR.dup[0];
  if(!confirmBox(`${o.name} (${o.pno}) has this number already, stock ${o.stock}.\n\nOK = save anyway\nCancel = change the number`))return;
  d=await api('POST',`/mladd/edit/${p.id}`,{...b,anyway:true});}
 if(!d){if(LASTERR&&LASTERR.stock!=null&&OV&&OV.t==='mledit'){const was=String(I0.stock);if(String(x.stock)===was)x.stock=String(LASTERR.stock);p.stock=String(LASTERR.stock);I0.stock=String(LASTERR.stock);render();}return;}
 OV=null;await refreshState();await load();}
// Sam 19 Dec 2026 6:36 PM IST ("सबको फुल एडिट का ऑप्शन ... क्वांटिटी, रैक, एमआरपी, नाम, पार्ट नंबर ... स्टॉक डिक्रीज खाली गणेश"):
// Edit part of a Bike Surgeon part for every Inventory login (server/mladd.js edit). Double-click a part in the Parts list, its
// Edit button, or Edit part on its page. Everyone: name, part no., brand, model, description, rack, stock up, alert, MRP, HSN,
// bar code, batch; Ganesh and the owner also the purchase price, GST, Customer / Mechanic / Wholesaler % and a lower stock.
const BSED=s=>s==='BS'&&lockedS('BS')&&ONLY!=='ML';
const FED=()=>MLED()||BSED(UI.store);
const BEF=[['ben','name'],['besn','sn'],['beb','brand'],['bem','model'],['bed','descr'],['bemrp','mrp'],['becp','cp'],['betax','tax'],['berack','rack'],['best','stock'],['bewhy','why'],['benote','note'],['bedu','du'],['bedm','dm'],['bedw','dw'],['beal','alert'],['behsn','hsn'],['bebar','bar'],['bebat','batch']];
function keepBe(){if(!OV||OV.t!=='bsedit')return;for(const [id,k] of BEF){const el=document.getElementById(id);if(el)OV.v[k]=el.value.trim();}}
function bsEditModal(){const p=OV.p,v=OV.v,big=OV.boss,gs=S.lists.gst.map(String),tx=String(v.tax);
 const opts=(gs.includes(tx)?[]:[[tx,`${tx} % (now)`]]).concat(gs.map(g=>[g,g+' %']));
 const brands=[...new Set(S.lists.brands.filter(b=>b.store==='BS').map(b=>b.brand))],racks=[...new Set(S.lists.racks.filter(b=>b.store==='BS').map(b=>b.rack))];
 return modal(`Edit part · ${esc(p.name)}`,`<span class="muted"><span class="mono">${esc(p.sn||p.pno)}</span> · ${esc(STORES().BS||'Bike Surgeon')} · stock now <b>${esc(p.stock||'0')}</b>${p.rack?' · rack '+esc(p.rack):''}</span>
 <div class="mlgrid"><div class="mlcol">${field('ben','Part name *',v.name)}${field('besn','Part No. *',v.sn)}<small class="muted mlhint">A vendor bill finds the part by this number.</small>${field('beb','Brand *',v.brand,{list:'bebrl'})}${field('bem','Model',v.model)}${field('bed','Description',v.descr)}${field('bemrp','MRP *',v.mrp,{num:1})}${big?field('becp','Net Cost Price (purchase, with GST) *',v.cp,{num:1})+field('betax','GST % *',v.tax,{type:'select',opts}):''}${field('berack','Rack Number *',v.rack,{list:'berkl'})}</div>
 <div class="mlcol">${field('best','Stock *',v.stock,{num:1})}<small class="muted mlhint">${big?'The pieces on the rack now.':'You can only add pieces here. Ganesh or the owner lowers a stock.'}</small>${field('bewhy','Why does the stock change?',v.why,{type:'select',opts:[['','Pick it when you change the stock'],...OV.why.map(w=>[w,w])]})}${field('benote','Stock note',v.note)}${big?field('bedu','Customer discount %',v.du,{num:1})+field('bedm','Mechanic discount %',v.dm,{num:1})+field('bedw','Wholesaler discount %',v.dw,{num:1}):''}${field('beal','Alert at',v.alert,{num:1})}${field('behsn','HSN Code',v.hsn,{num:1})}${field('bebar','Bar code',v.bar)}${field('bebat','Batch',v.batch)}</div></div>
 <datalist id="bebrl">${brands.map(b=>`<option value="${esc(b)}">`).join('')}</datalist><datalist id="berkl">${racks.map(b=>`<option value="${esc(b)}">`).join('')}</datalist>
 <div class="row" style="flex-wrap:wrap"><button class="btn pri" style="padding:12px 18px">${ic('check')} Save</button>${UI.route==='part'?'':`<button type="button" class="btn" data-act="ml-page" data-id="${p.id}">${ic('box')} Part page</button>`}<small class="muted">Only what you change is saved, with your name in the stock log. New bills take it at once.</small></div>`,'bsedit',true);}
async function bsOpenEdit(id){const d=await api('GET',`/parts/${id}/full`);if(!d)return;const p=d.part;
 const v={name:p.name||'',sn:p.sn||'',brand:p.brand||'',model:p.model||'',descr:p.descr||'',mrp:n0(p.mrp),cp:n0(p.cp),tax:String(p.tax),rack:p.rack||'',stock:p.stock||'',why:'',note:'',du:n0(p.du),dm:n0(p.dm),dw:n0(p.dw),alert:String(p.alert||0),hsn:p.hsn||'',bar:p.bar||'',batch:p.batch||''};
 OV={t:'bsedit',p,v,init:{...v},boss:!!d.boss,why:Array.isArray(d.why)?d.why:STK_WHY};render();const el=document.getElementById('ben');if(el)el.focus();}
async function bsEditSave(){if(!OV||OV.t!=='bsedit')return;keepBe();const p=OV.p,x=OV.v,I0=OV.init,big=OV.boss,pct=v=>v!==''&&!(num(v)>=0&&num(v)<=100);
 const st0=/^\d+$/.test(String(I0.stock))?Number(I0.stock):null,stCh=String(x.stock)!==String(I0.stock),down=stCh&&(st0==null||Number(x.stock)<st0);
 const bad=!x.name?['ben','Type the Part name']:!x.sn&&I0.sn?['besn','Type the Part No.']:!x.brand&&I0.brand?['beb','Type the Brand']
  :!(num(x.mrp)>0)?['bemrp','Type the MRP of one piece']:big&&I0.cp!==''&&!(num(x.cp)>0)?['becp','Type the Net Cost Price of one piece']:big&&num(x.cp)>num(x.mrp)?['becp','The Net Cost Price cannot be more than the MRP']
  :!x.rack&&I0.rack?['berack','Type the Rack Number']:(x.stock===''&&I0.stock!=='')||(x.stock!==''&&!/^\d+$/.test(x.stock))?['best','Stock: whole pieces, 0 or more']
  :down&&!big?['best','Only Ganesh (the manager) or the owner can lower the stock. Ask Ganesh.']:stCh&&!x.why?['bewhy','Pick why the stock changes']
  :stCh&&!x.note&&(down||['Other','Lost / missing','Wrong entry'].includes(x.why))?['benote',down?'Write a short note: why is the stock less?':'Write a short note for this reason']
  :big&&pct(x.du)?['bedu','Customer discount %: 0 to 100']:big&&pct(x.dm)?['bedm','Mechanic discount %: 0 to 100']:big&&pct(x.dw)?['bedw','Wholesaler discount %: 0 to 100']
  :x.alert!==''&&!/^\d+$/.test(x.alert)?['beal','Alert at: a whole number, 0 or more']:null;
 if(bad){toast(bad[1]);const el=document.getElementById(bad[0]);if(el)el.focus();return;}
 const b={was:p.stock};let n=0;for(const [,k] of BEF){if(k==='why'||k==='note')continue;if(!big&&['cp','tax','du','dm','dw'].includes(k))continue;if(String(x[k])!==String(I0[k])){b[k]=x[k];n++;}}
 if(!n){toast('Nothing changed');return;}
 if(b.stock!=null){b.why=x.why;b.note=x.note;if(!confirmBox(`Set the stock of ${p.name} from ${p.stock||'0'} to ${b.stock}?`))return;}
 let d=await api('POST',`/parts/${p.id}/edit`,b);
 if(!d&&LASTERR&&Array.isArray(LASTERR.dup)&&LASTERR.dup.length){const o=LASTERR.dup[0];
  if(!confirmBox(`${o.name} (${o.pno}) has this Part No. already, stock ${o.stock}.\n\nOK = save anyway\nCancel = change the number`))return;
  d=await api('POST',`/parts/${p.id}/edit`,{...b,anyway:true});}
 if(!d){if(LASTERR&&LASTERR.stock!=null&&OV&&OV.t==='bsedit'){const was=String(I0.stock);if(String(x.stock)===was)x.stock=String(LASTERR.stock);p.stock=String(LASTERR.stock);I0.stock=String(LASTERR.stock);render();}return;}
 OV=null;await refreshState();await load();}
// a page of The Moto Lab panel opens a part's Edit here (#mledit-<its number in the Moto Lab parts list>)
let ME_PEND=null,PCLK=null;
function mlEditNo(no){if(!MLROLE)return;UI.store='ML';if(UI.route!=='parts'&&UI.route!=='part')go('parts');mlOpenEdit(null,no);}

// ---- admin: where every bill is
ROUTES.tracker={data:()=>api('GET','/flow/tracker'),view:d=>{d=d||{rows:[],kpi:{}};const k=d.kpi;
 return `${topbar('Restock tracker',`${ONLY?esc(STORES()[ONLY]||ONLY):'Bike Pharma'} · ${FB().tatHours||24} h for the Supervisor, then ${FB().tatHours||24} h for the Manager`)}
 <div class="kpis">${kpi('With Supervisor',k.nagaraj||0,'','newstock')}${kpi('With Manager',k.ganesh||0,'','pricing')}${kpi('At counters',k.counters||0)}${kpi('Late',k.late||0)}</div>
 ${card('Bills (open + last 7 days)',table(['Bill','Uploaded','Supervisor','Manager','Counters','Total','Now'],d.rows.map(r=>`<tr class="click" data-act="fbill" data-id="${r.id}"><td><div class="cell2"><b>${esc(r.vendor)}</b><small class="mono">${esc(r.invNo)} · ${esc(r.no)}</small></div></td><td><div class="cell2"><span>${esc(r.by)}</span><small class="mono">${esc(r.sentAt)}</small></div></td>
  <td>${tatTag(r.nagaraj)}</td><td>${r.ganesh?tatTag(r.ganesh):'—'}</td><td>${r.counters.done?pill('Done','green'):r.stage==='counters'?`${r.counters.s||0} / ${r.counters.n}`:'—'}</td><td class="num">${R2(r.total)} h</td><td>${stagePill(r.stage)}</td></tr>`),'No restock bill yet'))}`;}};

// ---- overlays, clicks and forms of the flow (called from the shared handlers)
function flowOverlay(){
 if(OV.t==='mlstk')return mlStkModal();
 if(OV.t==='mledit')return mlEditModal();
 if(OV.t==='bsedit')return bsEditModal();
 if(OV.t==='fdue'){const b=OV.b;return modal(`Change due date · ${esc(b.inv_no)}`,`<span class="muted">${esc(b.vendor_name)} · balance ${inr(b.balance,2)} · now due ${esc(dmy(b.due))}</span>${field('fdnew','New due date *',b.due,{type:'date'})}${field('fdwhy','Reason *','',{type:'area',rows:2,ph:'Vendor gave 15 more days on call'})}
  <button class="btn pri" style="padding:12px">Save new date</button>${OV.hist&&OV.hist.length?`<b>Earlier changes</b>${OV.hist.map(h=>`<small>${esc(h.at)} · ${esc(dmy(h.old))} → ${esc(dmy(h.new))} · ${esc(h.by)}: ${esc(h.why)}</small>`).join('')}`:''}`,'fdue');}
 if(OV.t==='cmgr')return `<div class="scrim" data-act="close-ov"><div class="modal" data-stop role="alertdialog" aria-label="Contact your manager" style="text-align:center;align-items:center"><span class="avatar p-orange" style="width:56px;height:56px">${ic('lock')}</span><h2 style="font-size:20px">Contact your manager</h2><p class="muted" style="margin:0">${esc(OV.name)} has no selling price yet. It cannot go into stock or be sold until the manager sets the price.</p><button class="btn pri" data-act="close-ov" style="padding:12px 28px">OK</button></div></div>`;
 // Sam 4 Dec 2026 (point 5): the bill photo, big, every page; the Manager sees the bill's price list beside it
 if(OV.t==='bfiles'){const f=OV.files[OV.i]||null,b=OV.b,mine=x=>BOSS||x.who===ME_U.name;
  const pages=OV.files.length?`<div class="row bf-tabs">${OV.files.map((x,i)=>`<button type="button" class="chip ${i===OV.i?'on':''}" data-act="bfi" data-i="${i}">${x.pdf?ic('doc'):''}Page ${i+1}</button>`).join('')}</div>`:'';
  const view=f?(f.pdf?`<div class="bf-pdf">${ic('doc')}<b>PDF · page ${OV.i+1}</b><a class="btn pri" href="${esc(f.url)}" target="_blank" rel="noopener">${ic('download')} Open the PDF</a></div>`
   :`<a class="bf-imgwrap" href="${esc(f.url)}" target="_blank" rel="noopener" title="Open full size"><img class="bf-img" src="${esc(f.url)}" alt="Bill page ${OV.i+1}"></a>`)
   :`<div class="empty">No bill photo yet${OV.canAdd?': add the photo or the PDF of the bill.':'.'}</div>`;
  const add=OV.canAdd&&OV.files.length<OV.max?`<label class="btn${OV.files.length?'':' pri'}" style="cursor:pointer">${ic('upload')} Add bill photo<input type="file" accept="image/jpeg,image/png,image/webp,application/pdf" multiple data-act="bf-add" hidden></label>`:'';
  const ls=OV.lines&&OV.lines.length?`<div class="bf-list"><b>Price list of the bill</b>${table(['Part','Qty','MRP','Rate','Disc.'],OV.lines.map(l=>`<tr><td><div class="cell2"><b>${esc(l.name)}</b><small class="mono">${esc(l.pno)}</small></div></td><td class="num">${l.qty}</td><td class="num">${l.mrp>0?inr(l.mrp,2):'—'}</td><td class="num">${inr(l.rate,2)}</td><td class="num">${l.disc!=null&&l.disc>=0?esc(l.disc)+' %':'—'}</td></tr>`))}</div>`:'';
  return `<div class="scrim" data-act="close-ov"><div class="modal wide bfbox" data-stop role="dialog" aria-label="Bill photo"><div class="between"><h2 style="font-size:18px">${ic('cam')} Bill photo${b?` · ${esc(b.vendor_name||'')} · <span class="mono">${esc(b.inv_no||'')}</span>`:''}</h2><button type="button" class="btn" data-act="close-ov" aria-label="Close">${ic('x')}</button></div>
   <div class="between" style="flex-wrap:wrap;gap:8px">${pages}<span class="row">${f&&mine(f)?`<button type="button" class="btn sm" data-act="bfdel" data-id="${f.id}">${ic('x')} Remove this page</button>`:''}${add}</span></div>
   <div class="bf-grid${ls?'':' one'}"><div class="bf-view">${view}${f?`<small class="muted">Added by ${esc(f.who)} · ${esc(dmy(f.at))}</small>`:''}</div>${ls}</div></div></div>`;}
 // the Manager's history of a part: every block and the pieces sold from it, oldest out first
 if(OV.t==='hist'){const h=OV.h,p=h.part;
  const sold=s=>s.length?table(['Bill','Day','Pieces','Customer','Price each','Discount'],s.map(x=>`<tr><td class="mono">${esc(x.bill)}</td><td>${esc(dmy(x.day))}</td><td class="num">${x.qty}</td><td>${esc(x.type||'—')}</td><td class="num">${x.each!=null?inr(x.each,2):'—'}</td><td class="num">${x.disc!=null?esc(x.disc)+' %':'—'}</td></tr>`)):'<small class="muted">Nothing sold from it yet</small>';
  const blk=(t,sub,left,s)=>`<section class="hblk"><div class="between"><span class="cell2"><b>${t}</b><small>${sub}</small></span>${pill(`${left} left`,left>0?'green':'gray')}</div>${sold(s)}</section>`;
  return `<div class="scrim" data-act="close-ov"><div class="modal wide" data-stop role="dialog" aria-label="Full history"><div class="between"><h2 style="font-size:18px">Full history · ${esc(p.name)} <small class="mono muted">${esc(p.pno)}</small></h2><button type="button" class="btn" data-act="close-ov" aria-label="Close">${ic('x')}</button></div>
   <small class="muted">Stock now ${p.stock}. The oldest pieces go out first: Old stock, then each block in the order it came.</small>${h.salesErr?`<div class="demo">${esc(h.salesErr)}</div>`:''}${h.note?`<div class="demo">${esc(h.note)}</div>`:''}
   ${h.old.start>0||h.old.sold.length?blk('Old stock',`${h.old.start} pieces before the first block`,h.old.left,h.old.sold):''}
   ${h.blocks.map(b=>blk(esc(b.vendor),[b.billNo||b.vno,dmy(b.date),`${b.qty} came`,b.disc!=null&&`${b.disc} % off MRP`,b.cost!=null&&`purchase ${inr(b.cost,2)}`].filter(Boolean).map(x=>esc(x)).join(' · '),b.left,b.sold)).join('')||'<div class="empty">No vendor bill block for this part yet</div>'}
   ${h.notFrom.length?blk('Sold with no block left',`${h.notFrom.reduce((s,x)=>s+x.qty,0)} pieces`,0,h.notFrom):''}${h.before.bills?`<small class="muted">${plural(h.before.bills,'bill')} (${h.before.qty} pieces) before the first block are not shown.</small>`:''}</div></div>`;}
 return '';}
async function flowClick(a,t,id){
 switch(a){
  case 'ml-stk':keepMa();await mlOpenStk(id);return true;
  case 'ml-edit':await mlOpenEdit(id);return true;
  case 'bs-edit':await bsOpenEdit(id);return true;
  case 'ml-page':OV=null;go('part',id);return true;
  case 'ml-copy':keepMa();await mlCopy(id);return true;
  case 'ml-img-x':keepMa();MA.img=null;MA.imgName='';render();return true;
  case 'stkback':try{if(window.parent!==window){parent.postMessage({bsOpen:{panel:'admin',route:'parts-requests'}},location.origin);return true;}}catch(e){}toast('Open the parts request in the Admin panel.');return true;
  case 'dshow':UI.dshow=t.dataset.t;await load();return true;
  case 'fpay':{const b=(DATA.bills||UI.calRows||[]).find(x=>x.id===+id)||(UI.calRows||[]).find(x=>x.id===+id);if(b){OV={t:'pay',b:{id:b.id,no:b.inv_no,balance:b.balance,bank:{acc_name:b.acc_name,acc_no:b.acc_no,ifsc:b.ifsc,bank_name:b.bank_name,branch:b.branch,upi:b.vendor_upi}}};render();}return true;}
  case 'fdue':{const b=(DATA.bills||[]).find(x=>x.id===+id)||(UI.calRows||[]).find(x=>x.id===+id);if(!b)return true;const h=await api('GET',`/flow/due-history?bill=${b.id}`);OV={t:'fdue',b,hist:(h||{}).rows||[]};render();return true;}
  case 'cm':UI.cm=t.dataset.m;UI.cday='';await load();return true;
  case 'cday':UI.cday=t.dataset.d;render();return true;
  case 'fu-add':keepFu();FU.lines.push({pno:'',name:'',brand:'',qty:1,rate:'',gst:18,mrp:''});render();return true;
  case 'fu-del':keepFu();FU.lines.splice(+t.dataset.i,1);render();return true;
  case 'fu-send':fuSend();return true;
  case 'fu-clear':if(confirmBox('Clear this bill and start again?')){fuReset();render();}return true;
  case 'fbill':go('fbill',id);return true;
  case 'nst':UI.nst=t.dataset.t;await load();return true;
  case 'arem':{const el=document.getElementById('arm-'+id);if(!el)return true;const r=t.dataset.r;let p=el.value.split('·').map(x=>x.trim()).filter(Boolean);p=p.includes(r)?p.filter(x=>x!==r):[...p,r];el.value=p.join(' · ').slice(0,200);remChips(id);return true;}
  case 'asave':act('POST',`/flow/bills/${id}/assign`,{lines:asgLines()});return true;
  case 'asend':{const ls=asgLines(),ml=((DATA||{}).bill||{}).store==='ML';
   if(!ml){const no=ls.filter(l=>!l.ctr);if(no.length){no.forEach(l=>{const s=document.getElementById('ac-'+l.id);if(s)s.classList.add('need');});const s=document.getElementById('ac-'+no[0].id);if(s)s.focus();toast(`Give a counter to every item (${no.length} without)`);return true;}}
   const rem=ls.filter(l=>l.remark).length;if(!confirmBox(BOSS?`Counters checked for ${plural(ls.length,'item')}${rem?`, ${plural(rem,'remark')}`:''}? Next: the selling price of this bill.`:`Send this bill to the Manager? ${plural(ls.length,'item')}${rem?`, ${plural(rem,'remark')}`:''}. You cannot change it after.`))return true;
   act('POST',`/flow/bills/${id}/assign`,{lines:ls,send:true},async()=>{if(SUP)go('newstock');else if(BOSS)go('pricing',id);else await load();});return true;}
  case 'pbill':go('pricing',id);return true;
  case 'pt':UI.pt=t.dataset.t==='done'?'done':'';await load();return true;
  case 'ptick':((DATA||{}).rows||[]).filter(l=>l.bill===+id).forEach(l=>{const c=document.querySelector(`[data-psel="${l.id}"]`);if(c)c.checked=true;});return true;
  case 'plink':{const l=((DATA||{}).rows||[]).find(x=>x.id===+id);if(!l)return true;const store=l.store,tick=()=>{const c=document.querySelector(`[data-psel="${l.id}"]`);if(c)c.checked=true;};
   const set=v=>{(UI.plink||(UI.plink={}))[l.id]=v;OV=null;render();tick();};
   const q0=l.pno||l.name||'';OV={t:'pick',q:q0,rows:[],store,then:p=>set({id:p.id,name:p.name,pno:p.pno,stock:p.stock,mrp:p.mrp,rack:p.rack||''})};render();
   const r=q0?await api('GET',`/parts?${qs({q:q0,store,size:30})}`):null;if(r&&OV&&OV.t==='pick'&&OV.q===q0){OV.rows=r.rows;render();}return true;}
  case 'price':{const ids=[...document.querySelectorAll('[data-psel]:checked')].map(x=>+x.dataset.psel);if(!ids.length){toast('Tick the items to update');return true;}return priceApprove(ids);}
  case 'pbulk':UI.pbulk=UI.pbulk||{};UI.pbulk[id]=!UI.pbulk[id];render();return true;
  case 'pball':pbRows(id).forEach(l=>{const c=document.querySelector(`[data-psel="${l.id}"]`);if(c)c.checked=t.checked;});return true;
  case 'pbset':{const rows=pbRows(id).filter(l=>{const c=document.querySelector(`[data-psel="${l.id}"]`);return c&&c.checked;});
   if(!rows.length){toast('Tick the items first: Select all, or tick them one by one');return true;}
   const bad=(v,lo,hi)=>v===''||!Number.isFinite(Number(v))||Number(v)<lo||Number(v)>hi;
   if(t.dataset.k==='disc'){const v=val('pbd-'+id);if(bad(v,0,99.99)){toast('Type the purchase discount: 0 to 99 %');const e=document.getElementById('pbd-'+id);if(e)e.focus();return true;}
    rows.forEach(l=>pbDisc(l,num(v)));toast(`Purchase discount ${num(v)} % set on ${plural(rows.length,'item')}. Check them, then press Save.`);return true;}
   const vs=[['pbu','pu'],['pbm','pmc'],['pbw','pw']].map(([k,r])=>[val(k+'-'+id),r]);
   if(vs.every(([v])=>v==='')){toast('Type the customer, mechanic or wholesaler discount');return true;}
   if(vs.some(([v])=>v!==''&&bad(v,0,99.99))){toast('Discounts must be 0 to 99 %');return true;}
   rows.forEach(l=>{if(l.store==='ML')return;for(const [v,r] of vs)if(v!==''){const e=document.getElementById(`${r}-${l.id}`);if(e)e.value=String(num(v));}priceLive(l.id,'pu');});
   toast(`Discounts set on ${plural(rows.filter(l=>l.store!=='ML').length,'item')}. Check them, then press Save.`);return true;}
  case 'pbsave':{const rows=pbRows(id);if(!rows.length)return true;
   act('POST','/flow/pricing/save',{lines:rows.map(l=>priceRaw(l))},async()=>{await load();});return true;}
  case 'pbdone':{const rows=pbRows(id);if(!rows.length)return true;const l0=rows[0];
   return priceApprove(rows.map(l=>l.id),`Done: all ${plural(rows.length,'item')} of ${l0.vendor}${l0.kind==='counter'?'':` ${l0.invNo}`} go into the parts list now with the stock, MRP, discounts, GST and alert. The bill leaves Waiting for price. OK?`);}
  case 'bfiles':{const bid=+id;const [f,b]=await Promise.all([api('GET',`/flow/bills/${bid}/files`),BOSS?api('GET',`/bills/${bid}`):null]);if(!f)return true;
   OV={t:'bfiles',bill:bid,files:f.files,canAdd:f.canAdd,max:f.max,i:0,b:b?b.bill:null,lines:b?b.lines:null};render();return true;}
  case 'bfi':if(OV&&OV.t==='bfiles'){OV.i=+t.dataset.i;render();}return true;
  case 'bfdel':{if(!OV||OV.t!=='bfiles'||!confirmBox('Remove this page of the bill photo?'))return true;const bid=OV.bill,d=await api('DELETE',`/flow/bills/${bid}/files/${id}`);if(!d)return true;toast(d.msg);
   const f=await api('GET',`/flow/bills/${bid}/files`);if(f&&OV&&OV.t==='bfiles'){Object.assign(OV,{files:f.files,canAdd:f.canAdd,i:0,changed:true});render();}return true;}
  case 'phist':{const d=await api('GET',`/parts/${id}/history`);if(d){OV={t:'hist',h:d};render();}return true;}
  case 'ca-pick':keepCa();OV={t:'pick',q:'',rows:[],store:caStore(),then:p=>{CA.part=p;Object.assign(CA,{pno:p.pno,name:p.name,brand:p.brand||'',mrp:p.mrp,gst:p.gst,hsn:p.hsn||''});OV=null;render();}};render();return true;
  case 'ca-clear':keepCa();CA.part=null;render();return true;
  case 'bwagain':{if(t.dataset.again&&!confirmBox('Open the part in the parts list first. Write again only if the new pieces are NOT there yet (else press Already in). Write again?'))return true;
   act('POST','/flow/lines/write',{ids:[+id],again:!!t.dataset.again});return true;}
  case 'bwdone':{if(!confirmBox('Mark as already in the parts list? Do this only after you see the new stock and prices there.'))return true;act('POST','/flow/lines/written',{ids:[+id]});return true;}
  case 'ctr':UI.ctr=t.dataset.c;UI.cb='';await load();return true;
  case 'cb':UI.cb=t.dataset.b;await load();return true;
  case 'stk':{if(t.dataset.st!=='priced'){OV={t:'cmgr',name:t.dataset.n};render();return true;}
   const shelf=t.dataset.sec||val('sh-'+id);if(!shelf){toast('Type the shelf number');document.getElementById('sh-'+id).focus();return true;}   // a section's item: no shelf (Sam 19 Dec)
   const d=await act('POST',`/flow/lines/${id}/stock`,{shelf});if(!d&&LASTERR&&LASTERR.contactManager){OV={t:'cmgr',name:t.dataset.n};render();}return true;}
 }
 return false;}
function flowChange(t,a){
 if(a==='fu-file'){fuFiles(t);return true;}
 if(a==='ml-img'){mlImg(t);return true;}
 if(t.id==='fwon'){act('POST','/flow/write-switch',{on:t.checked});return true;}
 if(t.id==='fuv'||t.id==='fudate'||t.id==='fugst'||t.id==='fuamt'){keepFu();render();return true;}   // Sam 6 Nov live test: credit days + due date show as soon as the vendor / date is picked
 if(t.id==='fustore'){keepFu();fuLookAll();return true;}
 if(a==='fu-l'){keepFu();const l=FU.lines[+t.dataset.i];if(!l)return true;const k=t.dataset.k;l[k]=t.value;l.unsure=(l.unsure||[]).filter(x=>x!==k);if(k==='mrp'&&l.mrpFrom!=='bill'&&l.mrpFrom!=='list')l.mrpFrom='';if(['pno','name','mrp'].includes(k))fuMark(+t.dataset.i);
  if(k==='pno'&&t.value.trim())fuLook(+t.dataset.i);else setTimeout(render,0);return true;}
 if(a==='dv'){UI.dv=t.value;load();return true;}
 if(a==='actr'){remChips(t.dataset.id);return true;}
 if(a==='bf-add'){bfAdd(t);return true;}
 if(t.dataset.pr){priceLive(t.dataset.pr,'c');return true;}
 return false;}
function stkLine(){if(!OV||OV.t!=='stk')return '';const now=Number(OV.part.stock)||0,m=document.getElementById('stmode')?val('stmode'):(OV.mode||'add'),q=(document.getElementById('stq')?val('stq'):(OV.q||'')).trim();
 if(!/^\d+$/.test(q))return m==='set'?`Type the number you counted. Now ${now}.`:`Type how many pieces came in. Now ${now}.`;const after=m==='set'?+q:now+(+q),d=after-now;return d===0?`No change: the stock stays ${now}.`:`Stock will be ${after} (${d>0?'+':''}${d}).${d<0?' Write a note: why is it less?':''}`;}
function stkPrev(t){if(t.id==='stmode'){OV.mode=t.value;const l=document.querySelector('label[for="stq"]');if(l&&l.firstChild)l.firstChild.textContent=t.value==='set'?'Counted number on the rack *':'How many pieces came in? *';const w=document.getElementById('stwhy');if(w&&['Came without a bill','Counted the rack'].includes(w.value))w.value=t.value==='set'?'Counted the rack':'Came without a bill';}
 const el=document.getElementById('stprev');if(el)el.textContent=stkLine();}
function flowInput(t){if(OV&&OV.t==='stk'&&(t.id==='stq'||t.id==='stmode')){stkPrev(t);return true;}if(MA.st==='BS'&&UI.route==='ctradd'&&/^ml(mrp|cp|pd|du|dw|dm|b)$/.test(t.id)){bsLive(t);return true;}if(/^ml(mrp|cp|st|buy)$/.test(t.id)){mlMargin();return true;}if(t.dataset.pr){if(t.id.startsWith('pd-'))t.dataset.dirty='1';priceLive(t.dataset.pr,t.id.split('-')[0]);return true;}if(t.dataset.arm){remChips(t.dataset.arm);return true;}if(t.id&&t.id.startsWith('ppn-')){t.classList.toggle('need',!t.value.trim());return true;}if(t.dataset.act==='fu-l'&&['pno','name','mrp'].includes(t.dataset.k)){const l=FU.lines[+t.dataset.i];if(l){l[t.dataset.k]=t.value;fuMark(+t.dataset.i);}return true;}return false;}
// a bill page that does not load says why on the page, not a broken picture (Sam 16 Dec 12:40 PM IST: Nagaraj and Ganesh saw an
// error, not the photo)
document.addEventListener('error',async e=>{const i=e.target;if(!(i instanceof HTMLImageElement)||!i.classList.contains('bf-img')||i.dataset.err)return;i.dataset.err='1';
 let why='';try{const r=await fetch(i.getAttribute('src'),{cache:'no-store'});const d=await r.json().catch(()=>null);why=String((d&&d.error)||(r.ok?'the file is not a picture':`the server answered ${r.status}`)).replace(/\.+$/,'');}catch(x){why='no connection'}
 const w=i.closest('.bf-imgwrap');if(w&&w.isConnected)w.outerHTML=`<div class="empty">${ic('alert')} This page of the bill could not be shown: ${esc(why)}. Send this screen to the owner.</div>`;},true);
// Add bill photo (the viewer): each picked page goes up as it is, full quality
const fileData=f=>new Promise(r=>{const fr=new FileReader();fr.onload=()=>r(fr.result);fr.onerror=()=>r('');fr.readAsDataURL(f);});
async function bfAdd(input){const files=[...input.files];if(!files.length||!OV||OV.t!=='bfiles')return;const bid=OV.bill;
 if(files.length+OV.files.length>OV.max){toast(`A bill keeps at most ${OV.max} pages. Remove one first.`);return;}
 for(const f of files){if(f.size>8*1024*1024){toast(`${f.name} is bigger than 8 MB`);return;}if(!/^(image\/(jpeg|png|webp)|application\/pdf)$/.test(f.type)){toast(`${f.name}: pick a JPG, PNG or WEBP photo, or a PDF`);return;}}
 let ok=0;for(const f of files){const data=await fileData(f);if(!data||!await api('POST',`/flow/bills/${bid}/files`,{data}))break;ok++;}
 if(ok)toast(ok>1?`${ok} pages added.`:'Bill photo added.');
 const r=await api('GET',`/flow/bills/${bid}/files`);if(r&&OV&&OV.t==='bfiles'&&OV.bill===bid){Object.assign(OV,{files:r.files,canAdd:r.canAdd,i:Math.max(0,r.files.length-1),changed:OV.changed||ok>0});render();}}
async function flowSubmit(f){
 if(f==='mledit'){await mlEditSave();return true;}
 if(f==='bsedit'){await bsEditSave();return true;}
 if(/^ml(find|add|stk)$/.test(f))return mlSubmit(f);
 if(f==='ctradd'){keepCa();const b={part:CA.part?CA.part.id:undefined,pno:CA.pno,name:CA.name,brand:CA.brand,qty:num(CA.qty),mrp:num(CA.mrp),gst:num(CA.gst),hsn:CA.hsn,from:CA.from,note:CA.note};if(!CTR)b.ctr=CA.ctr;
  const bad=!b.pno?['cap','Type the part no.']:!b.name?['can','Type the part name']:!(b.qty>=1)||!Number.isInteger(b.qty)?['caq','How many pieces? (whole pieces)']:!(b.mrp>0)?['cam','Type the MRP of one piece']:!CTR&&!ONLY&&!b.ctr?['cac','Pick the counter']:null;
  if(bad){toast(bad[1]);const el=document.getElementById(bad[0]);if(el)el.focus();return true;}
  const d=await api('POST','/flow/counter-add',b);if(!d)return true;toast(d.msg);Object.assign(CA,{part:null,pno:'',name:'',brand:'',qty:'1',mrp:'',gst:18,hsn:'',from:'',note:'',ctr:''});await refreshState();go(ONLY?'pricing':'counter');return true;}
 if(f==='stkadd'){const t=STK.tok,p=DATA&&DATA.part;const b={q:num(val('skq'))};if(!p)Object.assign(b,{name:val('skn'),pno:val('skp'),mrp:num(val('skm')),gst:num(val('skg')),cost:num(val('skc')),hsn:val('skh')});
  if(!(b.q>=1)){toast('How many pieces go into stock?');return true;}if(!p&&!(b.mrp>0)){toast('Write the MRP of one piece.');return true;}if(!p&&!(b.cost>0)){toast('Write the price paid for one piece.');return true;}
  const d=await api('POST',`/stk/${t}`,b);if(!d)return true;STK.done={msg:d.msg,warn:d.warn||''};if(d.warn)toast(d.warn);else toast(d.msg);await refreshState();render();return true;}
 if(f==='fdue'){act('POST',`/flow/bills/${OV.b.id}/due`,{due:val('fdnew'),why:val('fdwhy')});return true;}
 if(f==='fctr'){const c={};document.querySelectorAll('[data-fctr]').forEach(i=>{const v=i.value.split(',').map(x=>x.trim()).filter(Boolean);if(v.length)c[i.dataset.fctr]=v;});act('POST','/flow/counters',{counters:c});return true;}
 if(f==='fmail'){act('POST','/flow/price-mail',{to:val('fmto')});return true;}
 return false;}
const flowSettings=()=>OWNER?card('Bike Pharma restock',`<form class="grid" data-form="fctr" novalidate><b>Counters and their brands</b>${Object.entries(FB().counters).concat([[`C${Object.keys(FB().counters).length+1}`,[]]]).slice(0,9).map(([c,l])=>field('fc-'+c,c,l.join(', '),{ph:'Brand, Brand'})).join('').replace(/id="fc-(C\d)"/g,'id="fc-$1" data-fctr="$1"')}<button class="btn pri" style="align-self:flex-start">Save counters</button></form>
`)+flowWriteCard():'';
// update 26: approved purchase bills straight into the parts list (owner's switch; the login is made once on the server)
const flowWriteCard=()=>{const w=FB().write;if(!w)return '';const st=(FB().stores||[]);
 return card('Purchase bills into the parts list',`<small class="muted">When the Manager approves a purchase bill, its stock, selling price, discounts, GST and alert go straight into the parts list. New parts are added with all their details. Every change is logged with who, when, old and new.</small>
  ${w.login?`<label class="row" style="font-weight:600"><input type="checkbox" id="fwon" ${w.on?'checked':''}> Write approved bills into the parts list</label><small class="muted">${['BS','ML'].map(s=>`${SWN[s]}: ${w.stores[s].on?'on':w.stores[s].live?'off':'not connected'}`).join(' · ')}</small>`
  :`<b style="color:var(--orangeT)">Not set up yet</b><small class="muted">On the server, as root, once: <span class="mono">bash /root/bs-erp-update.sh stock</span>${st.length?'':' (after the parts link is on)'}</small>`}`);};

// ---------------- overlays (forms in a box)
function overlay(){if(!OV)return '';const p=OV.part;
 const fo=flowOverlay();if(fo)return fo;
 if(OV.t==='edit')return modal(`Edit · ${esc(p.name)}`,partForm(p,false)+`<button class="btn pri" style="padding:12px">Save</button>`,'edit',true);
 if(OV.t==='mrp')return modal(`Change MRP · ${esc(p.name)}`,`<span class="muted"><span class="mono">${esc(p.pno)}</span> · MRP now <b>${inr(p.mrp,2)}</b></span>${field('mrpnew','New MRP of 1 piece (₹) *',p.mrp,{num:1})}<small class="muted">Type the MRP printed on the box.${p.gstIncl===false?` GST ${esc(p.gst)} % is added on top of this MRP in the bill.`:''} The customer, mechanic and wholesaler prices follow the new MRP (their discounts stay). Every change is in the stock log with your name.</small><button class="btn pri" style="padding:12px">Save MRP</button>`,'mrp');
 if(OV.t==='stk')return modal(`Change stock · ${esc(p.name)}`,`<span class="muted"><span class="mono">${esc(p.pno)}</span> · In stock now <b>${esc(p.stock)}</b></span>${field('stmode','What do you want to do? *',OV.mode||'add',{type:'select',opts:[['add','Add pieces that came in'],['set','Set the number counted on the rack']]})}${field('stq',OV.mode==='set'?'Counted number on the rack *':'How many pieces came in? *',OV.q||'',{num:1})}${field('stwhy','Why? *',OV.why||(OV.mode==='set'?'Counted the rack':'Came without a bill'),{type:'select',opts:STK_WHY})}${field('stnote','Note',OV.note||'',{ph:'Where they came from, what happened'})}<div class="demo" id="stprev" role="status">${stkLine()}</div><small class="muted">The bills take the new stock at once. Every change is in the stock log with your name.${BOSS?'':' Only Ganesh (the manager) or the owner can lower a stock.'}</small><button class="btn pri" style="padding:12px">Save stock</button>`,'stk');
 if(OV.t==='reduce')return modal(`Cut stock · ${esc(p.name)}`,`<span class="muted">${p.stock} in stock. Every cut is in the stock log with your name.</span>${field('rq','How many?','',{num:1})}${field('rwhy','Why?','Damaged',{type:'select',opts:S.lists.reduceWhy})}${field('rnote','Note','',{ph:'What happened'})}<button class="btn pri" style="padding:12px">Cut from stock</button>`,'reduce');
 if(OV.t==='return')return modal(`Customer return · ${esc(p.name)}`,`${field('tq','How many came back?','1',{num:1})}${field('tbill','Bill no. of the sale *','',{ph:'BS-4021'})}${field('tnote','Note','',{ph:'Not fitting, wrong model …'})}<button class="btn pri" style="padding:12px">Put back in stock</button>`,'return');
 if(OV.t==='vreturn')return modal(`Back to vendor · ${esc(p.name)}`,`${field('vrv','Vendor','',{type:'select',opts:S.lists.vendors.filter(v=>v.active).map(v=>[v.id,v.name])})}${field('vrq','How many?','1',{num:1})}${COST?field('vrr','Rate (₹)',p.cost,{num:1}):''}${field('vrw','Why?','',{ph:'Damaged in box, wrong part …'})}<button class="btn pri" style="padding:12px">Send back</button>`,'vreturn');
 if(OV.t==='order')return modal('Add to order sheet',`${OV.name?`<b>${esc(OV.name)}</b>`:`${field('oname','Part name *')}${field('opno','Part no.')}${field('obrand','Brand')}`}${field('oqty','Quantity',OV.q||1,{num:1})}${field('ovend','Vendor','',{list:'dlv'})}<datalist id="dlv">${S.lists.vendors.map(v=>`<option value="${esc(v.name)}">`).join('')}</datalist>${field('oprom','Promised day','',{type:'date'})}${OV.again?field('oagain','',true,{type:'check',text:'Order again (it is already on the sheet)'}):''}<button class="btn pri" style="padding:12px">Add</button>`,'order');
 if(OV.t==='oedit')return modal('Change order row',`${field('eq','Quantity',OV.o.qty,{num:1})}${field('ev','Vendor',OV.o.vendor)}${field('ep','Promised day',OV.o.promise,{type:'date'})}<button class="btn pri" style="padding:12px">Save</button>`,'oedit');
 if(OV.t==='orecv')return modal('Goods received',`${field('rq2','How many came?',OV.left,{num:1})}<span class="muted">They go into stock now.</span><button class="btn pri" style="padding:12px">Received</button>`,'orecv');
 if(OV.t==='pick')return `<div class="scrim" data-act="close-ov"><div class="panel" data-stop role="dialog" aria-label="Pick a part"><div class="in">${ic('search')}<input id="pk" placeholder="Type part no. or name, or scan" value="${esc(OV.q||'')}" autocomplete="off"><button class="btn" data-act="close-ov" aria-label="Close">${ic('x')}</button></div><div class="res">${(OV.rows||[]).map(p=>`<button class="ri" data-act="picked" data-id="${p.id}"><span class="cell2" style="flex:1"><b>${esc(p.name)}</b><small><span class="mono">${esc(p.pno)}</span> · ${esc(p.model||p.brand||'')} · stock ${p.stock} · ${inr(p.mrp)}</small></span></button>`).join('')||`<div class="empty">${OV.q?'No match':'Start typing'}</div>`}</div></div></div>`;
 if(OV.t==='newline')return modal('New part on this bill',`${grid(180,[field('npno','Part no. *'),field('nname','Part name *'),field('nbrand','Brand'),field('nmodel','Model'),field('nmrp','MRP (₹) *','',{num:1}),field('nhsn','HSN'),field('ngst','GST %',18,{type:'select',opts:S.lists.gst}),field('nalert','Low-stock alert at',1,{num:1}),field('nrack','Rack')].join(''))}<button class="btn pri" style="padding:12px">Add line</button>`,'newline',true);
 if(OV.t==='vendor')return modal(OV.v?`Edit · ${esc(OV.v.name)}`:'New vendor',`${field('vname','Name *',OV.v?OV.v.name:OV.name)}${field('vphone','Phone',OV.v&&OV.v.phone,{num:1})}${field('vgst','GSTIN',OV.v?OV.v.gstin:OV.gstin)}${field('vaddr','Address',OV.v&&OV.v.address)}${field('vdays','Credit days',OV.v?OV.v.days:30,{num:1})}${field('vbr','Brands they supply',OV.v&&OV.v.brands,{ph:'Hero, Honda'})}${PAYS?`<div class="fsec"><b>Bank details for payment</b><small class="muted">All five, or leave all empty.</small></div>${field('vaccn','Account holder name',OV.v&&OV.v.acc_name)}${field('vaccno','Account number',OV.v&&OV.v.acc_no,{num:1})}${field('vaccno2','Account number again',OV.v&&OV.v.acc_no,{num:1})}${field('vifsc','IFSC',OV.v&&OV.v.ifsc,{ph:'SBIN0001234'})}${field('vbname','Bank name',OV.v&&OV.v.bank_name,{ph:'State Bank of India'})}${field('vbranch','Branch',OV.v&&OV.v.branch,{ph:'P B Road, Davanagere'})}${field('vbank','UPI id (optional)',OV.v&&OV.v.bank,{ph:'name@okaxis'})}`:''}${COST?field('vopen','Opening dues (₹)',OV.v?OV.v.opening:0,{num:1}):''}${OV.v?field('vact','',!!OV.v.active,{type:'check',text:'Active'}):''}<button class="btn pri" style="padding:12px">Save</button>`,'vendor');
 if(OV.t==='pay')return modal(`Pay · ${esc(OV.b.no)}`,`<span class="muted">Balance ${inr(OV.b.balance,2)}</span>${OV.b.bank&&OV.b.bank.acc_no?`<div class="cell2" style="background:var(--bg2,rgba(127,127,127,.08));padding:10px;border-radius:8px"><small class="muted">Pay to</small><b>${esc(OV.b.bank.acc_name)}</b><small class="mono">A/c ${esc(OV.b.bank.acc_no)} · IFSC ${esc(OV.b.bank.ifsc)}</small><small>${esc(OV.b.bank.bank_name)}, ${esc(OV.b.bank.branch)}${OV.b.bank.upi?' · UPI '+esc(OV.b.bank.upi):''}</small></div>`:OV.b.bank?pill('Vendor bank details missing: add them in Vendors','orange'):''}${field('pamt','Amount (₹)',OV.b.balance,{num:1})}${field('pmode','Mode','Bank',{type:'select',opts:S.lists.payModes})}${field('pref','Ref / UTR / cheque no.')}${field('pday','Day',S.clock.today,{type:'date'})}${field('pclr','',false,{type:'check',text:'Clear the bill (vendor gave a discount for the rest)'})}<button class="btn pri" style="padding:12px">Save payment</button>`,'pay');
 // Sam 19 Dec 2026 6:36 PM IST: the owner removes a test vendor bill, or a vendor with its bills
 if(OV.t==='remove'){const c=OV.c,v=OV.v,nm=v?c.name:c.no;return modal(`Remove ${esc(nm)}?`,c.why?`<span>${esc(nm)} stays: ${esc(c.why)}.</span><span class="muted">${v?'A vendor with a bill in the stock, money paid or goods sent back stays.':'A bill whose items went into the stock, or with money paid, is cancelled on its page instead.'}</span><button type="button" class="btn" data-act="close-ov" style="padding:12px">OK</button>`:`<span>${v?`<b>${esc(c.name)}</b>${c.bills?` and its ${c.bills} bill${c.bills===1?'':'s'}`:''}`:`<b>${esc(c.no)}</b> (${esc(c.vendor)})`} will go out of every page: the uploads, Uploaded bills, Set price, the counters, Dues, the Payment calendar${v?' and the vendors list':' and the vendor\'s bills'}.</span><span class="muted">A copy is kept, so it can be brought back if this was a mistake.</span><button class="btn pri" style="padding:12px">${ic('x')} Remove</button>`,'remove');}
 if(OV.t==='cancel')return modal(`Cancel · ${esc(OV.b.no)}`,`<span class="muted">Its parts come out of stock again.</span>${field('cwhy','Why? *')}<button class="btn pri" style="padding:12px">Cancel the bill</button>`,'cancel');
 if(OV.t==='transfer'){const f=OV.f||{};return modal('New transfer',`${field('tdir','Direction',f.dir||'dvg-rnr',{type:'select',opts:[['dvg-rnr','Davanagere → Ranebennur (stock out)'],['rnr-dvg','Ranebennur → Davanagere (stock in)']]})}<div class="row"><button type="button" class="btn" data-act="tr-pick">${ic('search')} ${OV.p?`${esc(OV.p.name)}${OV.p.pno?' · '+esc(OV.p.pno):''} · stock ${esc(OV.p.stock)}`:'Pick the part'}</button></div>${OV.p?'':OV.live?`<span class="muted">Not in the parts list? Add it first in ${routeOk('ctradd')?'<button type="button" class="btn sm" data-go="ctradd">Add inventory</button>':'Add inventory'} with stock 0, then make the transfer. So a part is never added twice.</span>`:`<details><summary class="muted">Not in the list? (only Ranebennur → Davanagere)</summary>${grid(160,[field('tnpno','Part no.'),field('tnname','Part name'),field('tnmrp','MRP (₹)','',{num:1})].join(''))}</details>`}${field('tqty','Quantity',f.qty??1,{num:1})}${field('tmargin','Margin %',f.margin??0,{num:1})}${field('tday','Day',f.day||S.clock.today,{type:'date'})}${field('tnote','Note',f.note||'')}<button class="btn pri" style="padding:12px">Save transfer</button>`,'transfer');}
 if(OV.t==='bulk')return modal(`Change ${UI.sel.size} parts together`,`<span class="muted">Only filled boxes change.</span>${grid(160,[field('brack','Rack'),field('balert','Alert at','',{num:1}),field('bdu','Customer disc %','',{num:1}),field('bdm','Mechanic disc %','',{num:1}),field('bdw','Wholesale disc %','',{num:1}),field('bgst','GST %','',{type:'select',opts:[['','No change'],...S.lists.gst.map(g=>[g,g+' %'])]}),field('bhsn','HSN')].join(''))}<button class="btn pri" style="padding:12px">Change them</button>`,'bulk',true);
 if(OV.t==='acc')return modal('New login',`${field('aname','Name *')}${field('aphone','Phone *','',{num:1})}${field('arole','Role','store',{type:'select',opts:[['store','Store keeper'],['manager','Inventory manager'],['accountant','Accountant'],['cashier','Cashier (uploads vendor bills)'],['supervisor','Supervisor (New stock)'],['counter','Counter staff'],['owner','Owner']]})}${field('actr','Counter (only for counter staff)','',{type:'select',opts:[['','—'],...Object.keys(FB().counters).map(c=>[c,ctrLabel(c)])]})}${field('apin','4-digit PIN *','',{num:1})}<button class="btn pri" style="padding:12px">Add login</button>`,'acc');
 if(OV.t==='accpin')return modal('New PIN',`${field('npin','4-digit PIN','',{num:1})}<span class="muted">The person is signed out everywhere and uses the new PIN.</span><button class="btn pri" style="padding:12px">Save PIN</button>`,'accpin');
 if(OV.t==='stickers'){const st=STKSET(),list=stkList(),tot=list.reduce((s,x)=>s+x.n,0);
  return `<div class="scrim" data-act="close-ov"><div class="modal wide" data-stop><div class="between"><h2 style="font-size:18px">Stickers · ${tot}</h2><span class="row"><button class="btn pri" data-act="stk-print" ${tot?'':'disabled'}>${ic('printer')} Print</button><button class="btn" data-act="close-ov" aria-label="Close">${ic('x')}</button></span></div>
  <div class="row" style="flex-wrap:wrap;gap:10px;align-items:flex-end"><label class="field" style="min-width:190px">Label size on this PC<select class="sel" data-act="stk-size">${STK_SIZES.map(([k,l])=>`<option value="${k}" ${st.size===k?'selected':''}>${l}</option>`).join('')}</select></label>
  ${st.size==='a4'?'':`<label class="field" style="min-width:150px">Labels in one row<select class="sel" data-act="stk-across">${[1,2].map(n=>`<option value="${n}" ${+st.across===n?'selected':''}>${n}</option>`).join('')}</select></label>`}</div>
  ${OV.parts.length?`<div class="stkrows">${OV.parts.map(p=>`<div class="stkrow"><span class="stknm"><b>${esc(p.name)}</b><span class="mono muted">${esc(p.bar||p.pno)}</span></span><span class="stkc"><small class="muted">Copies</small><input class="inp" type="number" min="0" max="99" inputmode="numeric" value="${stkN(p.id)}" data-act="stk-n" data-id="${p.id}" aria-label="Copies of ${esc(p.name)}"></span></div>`).join('')}</div>`:'<div class="empty">No parts picked</div>'}
  ${tot?`<iframe class="stkprev" title="Sticker preview" srcdoc="${esc(stkDoc(list,st,true))}"></iframe>`:'<div class="empty">No stickers to print</div>'}
  ${STK_HELP}</div></div>`;}
 return '';}

// Code 128 (set B) barcode as SVG, for sticker printers that print what the browser prints (css: the svg's size)
const C128=[212222,222122,222221,121223,121322,131222,122213,122312,132212,221213,221312,231212,112232,122132,122231,113222,123122,123221,223211,221132,221231,213212,223112,312131,311222,321122,321221,312212,322112,322211,212123,212321,232121,111323,131123,131321,112313,132113,132311,211313,231113,231311,112133,112331,132131,113123,113321,133121,313121,211331,231131,213113,213311,213131,311123,311321,331121,312113,312311,332111,314111,221411,431111,111224,111422,121124,121421,141122,141221,112214,112412,122114,122411,142112,142211,241211,221114,413111,241112,134111,111242,121142,121241,114212,124112,124211,411212,421112,421211,212141,214121,412121,111143,111341,131141,114113,114311,411113,411311,113141,114131,311141,411131,211412,211214,211232,2331112];
function code128(text,css='width:100%;height:46px'){const s=String(text).replace(/[^\x20-\x7E]/g,'');const codes=[104,...[...s].map(c=>c.charCodeAt(0)-32)];let sum=104;codes.slice(1).forEach((c,i)=>sum+=c*(i+1));codes.push(sum%103,106);
 let x=10,bars='';for(const c of codes){const w=String(C128[c]);for(let i=0;i<w.length;i++){const n=+w[i];if(i%2===0)bars+=`<rect x="${x}" y="0" width="${n}" height="50"/>`;x+=n;}}
 return `<svg viewBox="0 0 ${x+10} 50" preserveAspectRatio="none" shape-rendering="crispEdges" style="${css}" aria-label="Barcode ${esc(s)}">${bars}</svg>`;}
// Sam 16 Dec: a sticker comes out of the shop's label printer straight away. One sticker = one label of the roll
// (@page = the label size, so the printer feeds one label per sticker). Printed from a hidden frame, so the screen
// stays as it is; with Chrome started with --kiosk-printing there is no print box at all (STK_HELP, once per PC).
const STK_SIZES=[['76x38','3 × 1.5 inch (76 × 38 mm)'],['76x25','3 × 1 inch (76 × 25 mm)'],['50x25','50 × 25 mm'],['38x25','38 × 25 mm'],['50x30','50 × 30 mm'],['50x38','50 × 38 mm'],['75x50','75 × 50 mm'],['100x50','100 × 50 mm'],['a4','A4 sheet (normal printer, 3 in a row)']];
const STKSET=()=>{const d={size:'76x38',across:1};   // Sam 16 Dec 7:49 PM: the shop's labels are 3 × 1.5 inch
try{const o=JSON.parse(localStorage.getItem('bs-stk')||'{}');return {size:STK_SIZES.some(s=>s[0]===o.size)?o.size:d.size,across:+o.across===2?2:1};}catch(e){return d;}};
const stkSave=o=>{try{localStorage.setItem('bs-stk',JSON.stringify({...STKSET(),...o}));}catch(e){}};
const stkClamp=(v,lo)=>Math.max(lo,Math.min(99,Math.round(num(v))));
const stkN=id=>OV&&OV.copies&&OV.copies[id]!=null?OV.copies[id]:1;
const stkList=()=>OV.parts.map(p=>({p,n:stkN(p.id)})).filter(x=>x.n>0);
// bar width = whole dots of a 203 dpi label printer (8 dots per mm), so every bar prints sharp and scans; very long codes stretch instead
function stkOne(p,bh,bw){const code=String(p.bar||p.pno||'').trim(),m=num(p.mrp),sub=[p.brand,p.model].filter(Boolean).join(' · ');
 const mods=11*(code.replace(/[^\x20-\x7E]/g,'').length+2)+33,mw=Math.floor(bw*8/mods)/8,bcss=mw>=0.25?`display:block;width:${+(mods*mw).toFixed(3)}mm;height:${bh}mm;margin:0 auto`:`display:block;width:100%;height:${bh}mm`;
 return `<div class="lbl"><div class="nm">${esc(String(p.name||'').slice(0,90))}</div>${sub?`<div class="sub">${esc(sub.slice(0,70))}</div>`:''}${code?code128(code,bcss):`<div style="height:${bh}mm"></div>`}<div class="r"><span class="pn">${esc(code)}</span><span class="mrp">MRP ${inr(m,m%1?2:0)}</span></div><div class="sub">Rack ${esc(p.rack||'—')} · ${esc((S.lists.stores||{})[p.store]||'Bike Surgeon')}</div></div>`;}
function stkDoc(list,set,preview){
 const a4=set.size==='a4',[w,h]=a4?[62,30]:set.size.split('x').map(Number),across=a4?1:set.across,gap=2,pw=across*w+(across-1)*gap;
 const k=Math.min(w/50,h/25),pad=Math.max(1,1.1*k),padx=Math.max(1.5,2*k),f1=2.9*k,f2=2.1*k,f3=2.6*k;
 const bh=+Math.max(5,Math.min(0.45*h,h-2*pad-1.15*(f1+2*f2+f3)-1.6)).toFixed(2);
 const all=[];for(const {p,n} of list)for(let i=0;i<n;i++)all.push(p);
 const shown=preview?all.slice(0,24):all,L=shown.map(p=>stkOne(p,bh,w-2*padx)),pages=[];
 if(!a4)for(let i=0;i<L.length;i+=across)pages.push(`<div class="pg">${L.slice(i,i+across).join('')}</div>`);
 const css=`@page{size:${a4?'A4':`${pw}mm ${h}mm`};margin:${a4?'8mm':'0'}}*{box-sizing:border-box}html,body{margin:0;padding:0;background:#fff}
body{font-family:Arial,Helvetica,sans-serif;color:#000;-webkit-print-color-adjust:exact;print-color-adjust:exact}svg rect{fill:#000}
.pg{width:${pw}mm;height:${h}mm;display:flex;gap:${gap}mm;overflow:hidden;break-after:page;page-break-after:always}.pg:last-child{break-after:auto;page-break-after:auto}
.lbl{width:${w}mm;height:${h}mm;flex:none;padding:${pad}mm ${padx}mm;display:flex;flex-direction:column;justify-content:space-between;overflow:hidden}
.nm{font-weight:700;font-size:${f1}mm;line-height:1.15;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.sub{font-size:${f2}mm;line-height:1.15;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.r{display:flex;justify-content:space-between;align-items:baseline;gap:1mm;font-size:${f3}mm;line-height:1.15}
.pn{font-family:'Courier New',monospace;font-weight:700;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;min-width:0}.mrp{font-weight:700;white-space:nowrap}
.sheet{display:grid;grid-template-columns:repeat(3,${w}mm);gap:4mm}.sheet .lbl{outline:.2mm dashed #999;break-inside:avoid;page-break-inside:avoid}
@media screen{html{background:#e8e8e8}body{padding:10px}.pg{background:#fff;margin:0 auto 10px;outline:1px solid #aaa}.sheet{background:#fff;padding:4mm;margin:0 auto;width:max-content}}`;
 const more=preview&&all.length>shown.length?`<p style="font:12px Arial,sans-serif;text-align:center;color:#555">and ${all.length-shown.length} more</p>`:'';
 return `<!doctype html><html><head><meta charset="utf-8"><title>Stickers</title><style>${css}</style></head><body>${a4?`<div class="sheet">${L.join('')}</div>`:pages.join('')}${more}</body></html>`;}
// one hidden frame at a time; it goes away after the print (or after 2 minutes if the browser never says so)
function stkPrint(list){const n=list.reduce((s,x)=>s+x.n,0);if(!n)return;
 document.querySelectorAll('iframe.stkfr').forEach(f=>f.remove());
 const f=document.createElement('iframe');f.className='stkfr';f.title='Stickers';f.setAttribute('aria-hidden','true');f.tabIndex=-1;
 f.style.cssText='position:fixed;right:0;bottom:0;width:1px;height:1px;border:0;opacity:0;pointer-events:none';
 f.onload=()=>{const w=f.contentWindow;if(!w)return;w.addEventListener('afterprint',()=>setTimeout(()=>f.remove(),500));
  setTimeout(()=>{try{w.focus();w.print();}catch(e){toast('The sticker did not print: '+e.message);}},80);setTimeout(()=>f.isConnected&&f.remove(),120000);};
 f.srcdoc=stkDoc(list,STKSET(),false);document.body.appendChild(f);
 toast(n===1?'Sticker sent to the printer':`${n} stickers sent to the printer`);}
const STK_HELP=`<details class="stkhelp"><summary>First time on this PC: set up the label printer</summary><ol>
<li>The label printer (HPRT, TSC or other) must show in Windows <b>Printers</b>: install the maker's Windows driver (a USB cable is the surest). In its <b>Printing preferences</b>: paper size = the label size (3 × 1.5 inch = 76 × 38 mm), media = labels with gaps. Then <b>Tools › Calibrate</b> once (and after a new roll).</li>
<li>Print one sticker from here the normal way: pick the label printer, Margins Default, Print. Chrome remembers this printer.</li>
<li>Right-click the Chrome shortcut on the desktop › <b>Properties</b> › at the end of <b>Target</b> add a space and <span class="mono">--kiosk-printing</span> › OK. Close every Chrome window, then open Chrome from this shortcut. Now Print sends the sticker straight to the printer, with no print box.</li>
<li>If this PC also prints bills on another printer: make a second Chrome profile named Stickers, and do steps 2 and 3 only with that profile's shortcut.</li></ol></details>`;

// ---------------- events
root.addEventListener('dblclick',e=>{const tr=e.target.closest('tr[data-mle]');if(!tr||e.target.closest('input,button,a,select,[data-stop]'))return;e.preventDefault();clearTimeout(PCLK);PCLK=null;try{window.getSelection().removeAllRanges();}catch(x){}if(tr.dataset.mle==='BS')bsOpenEdit(tr.dataset.id);else mlOpenEdit(tr.dataset.id);});
root.addEventListener('click',async e=>{
 if(UI.route==='stockin'&&document.getElementById('sv'))keepSi();
 if(UI.route==='upload')keepFu();
 if(UI.route==='ctradd'&&ADDV())keepMa();   // a re-draw (part picker, new vendor) must not lose the typed vendor and bill no.
 const st=e.target.closest('[data-stop]');const t=e.target.closest('[data-act],[data-go],[data-go-count]');
 if(!t){return;}
 if(st&&!st.contains(t))return;
 if(t.dataset.goCount){go('count',t.dataset.goCount);return;}
 if(t.dataset.go){e.preventDefault();go(t.dataset.go);return;}
 const a=t.dataset.act,id=t.dataset.id;
 if(t.tagName==='INPUT'&&['sel','sel-all','photo','csvfile'].indexOf(a)<0&&t.type!=='checkbox')return;
 switch(a){
  case 'close-ov':if(e.target===t||t.tagName==='BUTTON'){const ch=OV&&OV.changed;OV=null;if(ch)await load();else render();}break;
  case 'menu':UI.menu=!UI.menu;render();break;
  case 'logout':await fetch('/api/logout',{method:'POST'}).catch(()=>{});location.reload();break;
  case 'nt':UI.nt=!UI.nt;if(UI.nt){ALERTS=null;render();const d=await api('GET','/alerts');ALERTS=d?d.alerts:[];if(S.unseen){api('POST','/alerts/seen',{});S.unseen=0;}}render();break;
  case 'alert':{const k=t.dataset.k,r=t.dataset.ref;UI.nt=false;if(['newstock','price','tat','disc'].includes(k)){go(k==='price'?'pricing':k==='disc'?'dues':k==='tat'?(SUP?'newstock':BOSS?'tracker':HOME):'newstock');break;}if(['low','out','neg','reduce','stock'].includes(k)){UI.q=r;UI.f='';go('parts');}else if(k==='newpart'){if(r)go('part',r);else go('ctradd');}else if(k==='count')go('count',r);else if(['due','late','bill'].includes(k)){UI.bq=r;go('bills');}else if(k==='link')go('settings');else render();break;}
  case 'store':UI.store=ONLY||t.dataset.s;UI.brand='';UI.page=1;UI.sel=new Set();await load();break;
  case 'part':e.preventDefault();if(t.dataset.mle){clearTimeout(PCLK);PCLK=setTimeout(()=>{PCLK=null;go('part',id);},280);break;}go('part',id);break;
  case 'vendor':go('vendor',id);break;
  case 'bill':go('bill',id);break;
  case 'pf':UI.f=t.dataset.f;UI.page=1;if(UI.route!=='parts')UI.route='parts';await load();break;
  case 'pg':UI.page=+t.dataset.p;await load();window.scrollTo(0,0);break;
  case 'sel':{const n=+id;t.checked?UI.sel.add(n):UI.sel.delete(n);render();break;}
  case 'sel-all':DATA.rows.forEach(p=>t.checked?UI.sel.add(p.id):UI.sel.delete(p.id));render();break;
  case 'sel-none':UI.sel=new Set();render();break;
  case 'stickers':{const d=await api('GET',`/parts?ids=${[...UI.sel].join(',')}&size=200`);if(d){OV={t:'stickers',parts:d.rows,copies:{}};render();}break;}
  case 'stickers-one':OV={t:'stickers',parts:[DATA.part],copies:{[DATA.part.id]:stkClamp(val('stkn')||1,1)}};render();break;
  case 'stk-now':stkPrint([{p:DATA.part,n:stkClamp(val('stkn')||1,1)}]);break;
  case 'stk-print':{const list=stkList();OV=null;render();stkPrint(list);break;}
  case 'bulk':OV={t:'bulk'};render();break;
  case 'edit-part':OV={t:'edit',part:DATA.part};render();break;
  case 'stk-edit':OV={t:'stk',part:DATA.part,mode:'add'};render();setTimeout(()=>{const el=document.getElementById('stq');if(el)el.focus();},30);break;
  case 'mrp-edit':OV={t:'mrp',part:DATA.part};render();setTimeout(()=>{const el=document.getElementById('mrpnew');if(el){el.focus();el.select();}},30);break;
  case 'reduce':OV={t:'reduce',part:DATA.part};render();break;
  case 'return-in':OV={t:'return',part:DATA.part};render();break;
  case 'vreturn':OV={t:'vreturn',part:DATA.part};render();break;
  case 'part-off':if(confirmBox('Remove this part from the list? Old bills keep it.'))act('POST',`/parts/${DATA.part.id}/active`,{active:false});break;
  case 'part-on':act('POST',`/parts/${DATA.part.id}/active`,{active:true});break;
  case 'join':if(confirmBox('Join the other rows into this one? Their stock, photos and sales move here.'))act('POST',`/parts/${DATA.part.id}/join`,{ids:t.dataset.ids.split(',').map(Number)});break;
  case 'photo-del':if(confirmBox('Remove this photo?'))act('DELETE',`/parts/${DATA.part.id}/photos/${t.dataset.pid}`);break;
  case 'wp-ok':t.disabled=true;act('POST','/webphotos/right',{ids:[+t.dataset.pid]});break;
  case 'wp-bad':t.disabled=true;act('POST',`/parts/${id}/photos/${t.dataset.pid}/wrong`);break;
  case 'wp-allok':{const ids=[...document.querySelectorAll('[data-act="wp-ok"]')].map(b=>+b.dataset.pid);if(ids.length&&confirmBox(`Keep all ${ids.length} photos on this page as right?`))act('POST','/webphotos/right',{ids});break;}
  case 'wp-page':UI.page=+t.dataset.p;load();break;
  case 'order-add':{let name='';if(DATA&&DATA.part&&+id===DATA.part.id)name=DATA.part.name;else{const r=(DATA&&DATA.rows||[]).find(x=>x.id===+id);name=r?r.name:'part';}OV={t:'order',part:+id,name,q:t.dataset.q||1};render();break;}
  case 'order-free':OV={t:'order'};render();break;
  case 'o-recv':OV={t:'orecv',id,left:t.dataset.left};render();break;
  case 'o-edit':OV={t:'oedit',o:DATA.rows.find(o=>o.id===+id)};render();break;
  case 'o-cancel':if(confirmBox('Cancel this order row?'))act('PATCH',`/orders/${id}`,{cancel:true});break;
  case 'count-new':CNT.rack='';CNT.lines=[];UI.route='countnew';await load();break;
  case 'count-save':{const lines=[...document.querySelectorAll('[data-cnt]')].filter(i=>i.value.trim()!=='').map(i=>({part:+i.dataset.cnt,counted:num(i.value)}));if(!lines.length){toast('Type at least one count');break;}const d=await act('POST','/counts',{rack:CNT.rack,lines},async d=>{go('count',d.no);});break;}
  case 'count-apply':act('POST',`/counts/${encodeURIComponent(UI.param)}/apply`,{});break;
  case 'count-drop':if(confirmBox('Drop this rack check? Stock stays as it is.'))act('POST',`/counts/${encodeURIComponent(UI.param)}/apply`,{drop:true});break;
  case 'gst-done':act('POST','/data-check/gst-done',{store:UI.store,pno:t.dataset.pno});break;
  case 'vendor-new':OV={t:'vendor'};render();break;
  case 'fu-vnew':keepFu();OV={t:'vendor',name:FU.vname||'',gstin:FU.gstin||''};render();break;
  case 'vendor-edit':OV={t:'vendor',v:DATA.vendor};render();break;
  case 'vr-done':act('POST',`/vendor-returns/${encodeURIComponent(t.dataset.no)}/done`,{status:t.dataset.s});break;
  case 'pay':OV={t:'pay',b:DATA.bill};render();break;
  case 'bill-cancel':OV={t:'cancel',b:DATA.bill};render();break;
  case 'bill-remove':case 'vendor-remove':{const v=a==='vendor-remove',c=await api('GET',`/remove/${v?'vendor':'bill'}/${id}`);if(!c)break;OV={t:'remove',v,id,c};render();break;}
  case 'bf':{const f=t.dataset.f;UI.blate=f==='late';UI.bst=f==='late'?'':f;await load();break;}
  case 'tr-new':OV={t:'transfer',live:!!(DATA&&DATA.live)};render();break;
  case 'tr-pick':{trKeep();const keep={...OV};OV={t:'pick',q:'',rows:[],store:'BS',then:p=>{OV={...keep,p};render();}};render();break;}
  case 'trday':{const n=+t.dataset.n,td=S.clock.today;let d=n?trShift(UI.trd||td,n):td;if(d>td)d=td;UI.trd=d;UI.trm=d.slice(0,7);UI.trq='';UI.trPick=true;await load();break;}
  case 'trpick':UI.trd=t.dataset.d;UI.trm=UI.trd.slice(0,7);UI.trq='';UI.trPick=true;await load();break;
  case 'trclr':UI.trq='';await load();break;
  case 'si-add':OV={t:'pick',q:'',rows:[],store:val('sstore')||SI.store,then:p=>{keepSi();if(SI.lines.some(l=>l.part===p.id)){toast('Already on this bill');OV=null;render();return;}SI.lines.push({part:p.id,p,qty:1,rate:COST&&p.cost?p.cost:'',gst:p.gst,mrp:p.mrp});OV=null;render();}};render();break;
  case 'si-new':keepSi();OV={t:'newline'};render();break;
  case 'si-del':keepSi();SI.lines.splice(+t.dataset.i,1);render();break;
  case 'si-save':saveStockIn();break;
  case 'picked':{const p=(OV.rows||[]).find(x=>x.id===+id);if(p&&OV.then)OV.then(p);break;}
  case 'tab':UI.tab=t.dataset.t;await load();break;
  case 'days':UI.days=+t.dataset.n;await load();break;
  case 'retry':act('POST',`/links/retry/${id}`,{});break;
  case 'acc-new':OV={t:'acc'};render();break;
  case 'acc-pin':OV={t:'accpin',id};render();break;
  case 'acc-onoff':act('PATCH',`/accounts/${id}`,{active:t.dataset.on==='1'});break;
  case 'push-on':pushOn();break;
  case 'csv-check':csvRun(true);break;
  case 'csv-load':csvRun(false);break;
  default:await flowClick(a,t,id);
 }});
const confirmBox=m=>window.confirm(m);
root.addEventListener('change',async e=>{const t=e.target;const a=t.dataset.act;
 if(flowChange(t,a))return;
 if(t.dataset.psel)pbSync();
 if(a==='photo'){for(const f of t.files){if(f.size>20*1024*1024){toast(`${f.name} is bigger than 20 MB`);continue;}const data=await new Promise(r=>{const fr=new FileReader();fr.onload=()=>r(fr.result);fr.readAsDataURL(f);});const d=await api('POST',`/parts/${DATA.part.id}/photos`,{data});if(d)toast(d.msg);}await refreshState();await load();}
 if(a==='csvfile'){const f=t.files[0];if(!f)return;UI.csv=await f.text();UI.csvName=f.name;UI.csvOk=false;UI.csvOut=null;OV=null;render();document.getElementById('csvname').textContent=f.name;}
 if(a==='si-l'){SI.lines[+t.dataset.i][t.dataset.k]=t.value;keepSi();setTimeout(render,0);}   // after Tab has moved on, so the next box keeps the cursor
 if(a==='oday'){UI.param=t.value;await load();}
 if(a==='trd'&&/^\d{4}-\d{2}-\d{2}$/.test(t.value)){const td=S.clock.today;UI.trd=t.value>td?td:t.value;UI.trm=UI.trd.slice(0,7);UI.trq='';UI.trPick=true;await load();}
 if(a==='trm'&&/^\d{4}-\d{2}$/.test(t.value)){const td=S.clock.today,m=t.value>td.slice(0,7)?td.slice(0,7):t.value,[y,mo]=m.split('-').map(Number),end=new Date(Date.UTC(y,mo,0)).toISOString().slice(0,10);UI.trm=m;UI.trd=end>td?td:end;UI.trq='';UI.trPick=false;await load();}
 if(a==='acc-role')act('PATCH',`/accounts/${t.dataset.id}`,{role:t.value});
 if(a==='stk-size'||a==='stk-across'){stkSave(a==='stk-size'?{size:t.value}:{across:+t.value});render();}   // kept on this PC
 if(a==='stk-n'&&OV&&OV.t==='stickers'){OV.copies[t.dataset.id]=stkClamp(t.value,0);render();}
});
root.addEventListener('input',async e=>{const t=e.target;
 if(flowInput(t))return;
 if(t.id==='pk'){OV.q=t.value;const q=t.value.trim();if(q.length<2){OV.rows=[];render();return;}clearTimeout(OV.tm);const st=OV.store||UI.store;OV.tm=setTimeout(async()=>{if(!OV||OV.t!=='pick'||OV.q!==t.value)return;const d=await api('GET',`/parts?${qs({q,store:st,size:30})}`);if(d&&OV&&OV.t==='pick'&&OV.q===t.value){OV.rows=d.rows;render();}},220);}});
function keepSi(){SI.vendor=val('sv')||SI.vendor;SI.invNo=val('sinv')||SI.invNo;SI.invDate=val('sdate')||SI.invDate;SI.store=val('sstore')||SI.store;SI.amount=val('samt');SI.notes=val('snotes');}
async function saveStockIn(){keepSi();if(!SI.vendor){toast('Pick the vendor');return;}if(!SI.invNo){toast("Type the vendor's bill number");return;}
 const body={vendor:+SI.vendor,invNo:SI.invNo,invDate:SI.invDate||S.clock.today,store:SI.store,amount:num(SI.amount)||undefined,notes:SI.notes,dupOk:!!val('sdup'),
  lines:SI.lines.map(l=>({...(l.part?{part:l.part}:{new:l.new}),qty:num(l.qty),rate:num(l.rate),gst:num(l.gst),mrp:num(l.mrp)||undefined}))};
 const d=await api('POST','/stock-in',body);
 if(!d){if(document.querySelector('.toast')&&/already entered/.test(document.querySelector('.toast').textContent)){SI.dup=true;render();}return;}
 toast(d.msg);Object.assign(SI,{vendor:'',invNo:'',invDate:'',lines:[],amount:'',notes:'',dup:false});await refreshState();go('bill',d.id);}
async function csvRun(dry){if(!UI.csv)return;const d=await api('POST','/import/parts-csv',{csv:UI.csv,store:UI.store,dryRun:dry});if(!d)return;UI.csvOut=d;UI.csvOk=dry&&!d.errors.length||dry;toast(d.msg);if(!dry){UI.csv=null;UI.csvOk=false;await refreshState();}render();}
async function pushOn(){if(!S.push){toast('Push is off on this server');return;}
 try{await new Promise((res,rej)=>{if(window.OneSignal)return res();const s=document.createElement('script');s.src='https://cdn.onesignal.com/sdks/web/v16/OneSignalSDK.page.js';s.onload=res;s.onerror=rej;document.head.appendChild(s);});
  window.OneSignalDeferred=window.OneSignalDeferred||[];
  OneSignalDeferred.push(async OS=>{await OS.init({appId:S.push.appId});await OS.Notifications.requestPermission();const id=OS.User.PushSubscription.id;if(id){const d=await api('POST','/push/device',{player:id});if(d)toast(d.msg);}else toast('Allow notifications in the browser, then press again.');});
 }catch(e){toast('Could not switch on push here.');}}

root.addEventListener('submit',async e=>{e.preventDefault();const f=e.target.dataset.form;
 if(await flowSubmit(f))return;
 if(f==='scan'){const q=val('scanq');if(!q)return;const d=await api('GET',`/parts/code/${encodeURIComponent(q)}?store=${UI.store}`);if(d&&d.rows.length===1){go('part',d.rows[0].id);return;}UI.q=q;UI.f='';UI.page=1;go('parts');return;}
 if(f==='trsearch'){UI.trq=val('trq');await load();return;}
 if(f==='pfilter'){UI.q=val('pq');UI.brand=val('pb');UI.sort=val('ps');UI.page=1;await load();return;}
 if(f==='mfilter'){UI.q2=val('mq');UI.why=val('mw');UI.from=val('mf');UI.to=val('mt');await load();return;}
 if(f==='bfilter'){UI.bq=val('bq');await load();return;}
 if(f==='cnt-rack'){CNT.rack=val('crack').toUpperCase();await load();return;}
 if(f==='add'){const b=partBody(true);if(!b.pno||!b.name){toast('Part number and name are needed');return;}const d=await api('POST','/parts',b);if(!d){render();return;}toast(d.msg);OV=null;await refreshState();go('part',d.id);return;}
 if(f==='edit'){const b=partBody(false);b.v=OV.part.v;act('PATCH',`/parts/${OV.part.id}`,b);return;}
 if(f==='mrp'){const v=val('mrpnew').trim();if(!(num(v)>0)){toast('Type the new MRP of one piece.');return;}act('POST',`/parts/${OV.part.id}/mrp`,{mrp:v,was:OV.part.mrp});return;}
 if(f==='stk'){OV.mode=val('stmode');OV.q=val('stq').trim();OV.why=val('stwhy');OV.note=val('stnote');const m=OV.mode,q=OV.q;if(!/^\d+$/.test(q)||(m==='add'&&+q<1)){toast(m==='set'?'Type the number you counted: whole pieces, 0 or more.':'How many pieces came in? Whole pieces, 1 or more.');return;}
  const d=await act('POST',`/parts/${OV.part.id}/stock`,{mode:m,qty:+q,was:OV.part.stock,why:OV.why,note:OV.note});if(!d&&LASTERR&&LASTERR.stock!=null&&OV&&OV.t==='stk'){OV.part={...OV.part,stock:LASTERR.stock};render();}return;}
 if(f==='reduce'){act('POST',`/parts/${OV.part.id}/reduce`,{qty:num(val('rq')),why:val('rwhy'),note:val('rnote')});return;}
 if(f==='return'){act('POST',`/parts/${OV.part.id}/return`,{qty:num(val('tq')),bill:val('tbill'),note:val('tnote')});return;}
 if(f==='vreturn'){act('POST','/vendor-returns',{vendor:+val('vrv'),part:OV.part.id,qty:num(val('vrq')),...(COST?{rate:num(val('vrr'))}:{}),why:val('vrw')});return;}
 if(f==='order'){const b=OV.part?{part:OV.part}:{name:val('oname'),pno:val('opno'),brand:val('obrand'),store:UI.store};Object.assign(b,{qty:num(val('oqty')),vendor:val('ovend'),promise:val('oprom'),again:!!val('oagain')});
  const d=await api('POST','/orders',b);if(!d){if(OV.part){OV.again=true;render();}return;}toast(d.msg);OV=null;await refreshState();await load();return;}
 if(f==='oedit'){act('PATCH',`/orders/${OV.o.id}`,{qty:num(val('eq')),vendor:val('ev'),promise:val('ep')});return;}
 if(f==='orecv'){act('PATCH',`/orders/${OV.id}`,{receive:num(val('rq2'))});return;}
 if(f==='newline'){const n={pno:val('npno'),name:val('nname'),brand:val('nbrand'),model:val('nmodel'),mrp:num(val('nmrp')),hsn:val('nhsn'),gst:num(val('ngst')),alert:num(val('nalert')),rack:val('nrack')};if(!n.pno||!n.name||!n.mrp){toast('Part no., name and MRP are needed');return;}SI.lines.push({new:n,qty:1,rate:'',gst:n.gst,mrp:n.mrp});OV=null;render();return;}
 if(f==='vendor'){const b={name:val('vname'),phone:val('vphone'),gstin:val('vgst'),address:val('vaddr'),days:num(val('vdays')),brands:val('vbr'),bank:val('vbank')};if(document.getElementById('vaccno'))Object.assign(b,{accName:val('vaccn'),accNo:val('vaccno'),accNo2:val('vaccno2'),ifsc:val('vifsc'),bankName:val('vbname'),branch:val('vbranch')});if(COST&&document.getElementById('vopen'))b.opening=num(val('vopen'));if(OV.v)b.active=!!val('vact');
  const d=await act(OV.v?'PATCH':'POST',OV.v?`/vendors/${OV.v.id}`:'/vendors',b,async d=>{if(UI.route==='stockin'){SI.vendor=d.id;render();}else if(UI.route==='upload'){FU.vendor=String(d.id);render();}else await load();});return;}
 if(f==='pay'){act('POST',`/bills/${OV.b.id}/pay`,{amount:num(val('pamt')),mode:val('pmode'),ref:val('pref'),day:val('pday'),clear:!!val('pclr')});return;}
 if(f==='remove'){const v=OV.v;act('POST',`/${v?'vendors':'bills'}/${OV.id}/remove`,{},async()=>{go(v?'vendors':'bills');});return;}
 if(f==='cancel'){act('POST',`/bills/${OV.b.id}/cancel`,{why:val('cwhy')});return;}
 if(f==='transfer'){const b={dir:val('tdir'),qty:num(val('tqty')),margin:num(val('tmargin')),day:val('tday'),note:val('tnote')};if(OV.p)b.part=OV.p.id;else if(!OV.live&&val('tnname'))b.new={pno:val('tnpno'),name:val('tnname'),mrp:num(val('tnmrp'))};act('POST','/transfers',b,async()=>{if(UI.route==='transfers'){UI.trd=b.day||S.clock.today;UI.trm=UI.trd.slice(0,7);UI.trq='';UI.trPick=true;}await load();});return;}
 if(f==='bulk'){const set={};[['rack','brack'],['alert','balert'],['dUser','bdu'],['dMech','bdm'],['dWhole','bdw'],['gst','bgst'],['hsn','bhsn']].forEach(([k,i])=>{const v=val(i);if(v!=='')set[k]=['rack','hsn'].includes(k)?v:num(v);});act('POST','/parts/bulk',{ids:[...UI.sel],set},async()=>{UI.sel=new Set();await load();});return;}
 if(f==='pin'){act('POST','/pin',{old:val('pold'),pin:val('pnew')});return;}
 if(f==='settings'){act('POST','/settings',{gst:val('sgst'),reduceAlert:num(val('sred')),alertPhones:val('sphones')});return;}
 if(f==='acc'){act('POST','/accounts',{name:val('aname'),phone:val('aphone'),role:val('arole'),pin:val('apin'),ctr:val('actr')||undefined});return;}
 if(f==='accpin'){act('PATCH',`/accounts/${OV.id}`,{pin:val('npin')});return;}
});
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&OV){const ch=OV.changed;OV=null;if(ch)load();else render();}});

// start on the page in the address (#parts, #part/12 …)
const fromHash=()=>{const sk=location.hash.slice(1).match(/^stock-add-([0-9a-f]{24})$/);if(sk)return ['stockadd',sk[1]];const me=location.hash.slice(1).match(/^mledit-(\d+)$/);if(me){ME_PEND=me[1];return ['parts'];}const h=location.hash.slice(1).split('/').map(x=>{try{return decodeURIComponent(x)}catch(e){return x}});return h[0]&&ROUTES[h[0]]?h:null;};
// a typed address or a pasted link (#part/12) opens that page
window.addEventListener('hashchange',()=>{const h=fromHash();if(ME_PEND){const pe=ME_PEND;ME_PEND=null;mlEditNo(pe);return;}if(h&&(h[0]!==UI.route||(h[1]||null)!==(UI.param==null?null:String(UI.param))))go(h[0],h[1]||null);});
(function(){const h=fromHash();if(h){UI.route=h[0];UI.param=h[1]||null;}const pe=ME_PEND;ME_PEND=null;if(pe){try{history.replaceState(null,'','#parts')}catch(e){}if(MLROLE)UI.store='ML';}load();if(pe&&MLROLE)mlOpenEdit(null,pe);})();
};
