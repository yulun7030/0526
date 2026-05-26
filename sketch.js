// sketch.js

let rainData = null;
let mergedData = []; // 用於存放合併座標後的測站資料
let isLoading = true;
let errorMessage = "";

// Mappa.js 相關設定
let myMap;
let canvas;
const mappa = new Mappa('Leaflet');
const mapOptions = {
  lat: 25.0330, // 台北市中心座標
  lng: 121.5654,
  zoom: 12,
  style: "https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
};

// 台北市 OpenData 降雨量 API 網址
const targetApiUrl = "https://wic.gov.taipei/OpenData/API/Rain/Get?stationNo=&loginId=open_rain&dataKey=85452C1D";

// 設定公共的 CORS 代理伺服器 (CORS Proxy)
// 代理伺服器會幫忙向台北市政府 API 拿取資料，並加上 Access-Control-Allow-Origin: * 的標頭回傳給瀏覽器
const proxyUrl = "https://corsproxy.io/?";

// 台北市主要測站經緯度座標對照表 (用於地圖定位)
const stationCoords = {
  "湖田國小": { lat: 25.1528, lon: 121.5323 },
  "大屯國小": { lat: 25.1741, lon: 121.4925 },
  "桃源國中": { lat: 25.1397, lon: 121.4914 },
  "北投國小": { lat: 25.1321, lon: 121.5005 },
  "陽明高中": { lat: 25.0945, lon: 121.5148 },
  "太平國小": { lat: 25.0610, lon: 121.5111 },
  "民生國中": { lat: 25.0602, lon: 121.5606 },
  "中正國中": { lat: 25.0336, lon: 121.5201 },
  "三興國小": { lat: 25.0303, lon: 121.5583 },
  "格致國中": { lat: 25.1362, lon: 121.5387 },
  "平等國小": { lat: 25.1278, lon: 121.5714 },
  "至善國中": { lat: 25.1014, lon: 121.5489 },
  "碧湖國小": { lat: 25.0811, lon: 121.5878 },
  "東湖國小": { lat: 25.0689, lon: 121.6169 },
  "瑠公國中": { lat: 25.0372, lon: 121.5847 },
  "舊莊國小": { lat: 25.0402, lon: 121.6186 },
  "博嘉國小": { lat: 25.0000, lon: 121.5886 },
  "北政國中": { lat: 24.9861, lon: 121.5786 },
  "長安國小": { lat: 25.0489, lon: 121.5283 },
  "萬華國中": { lat: 25.0278, lon: 121.4986 },
  "台灣大學(新)": { lat: 25.0175, lon: 121.5397 },
  "雙園": { lat: 25.0232, lon: 121.4925 },
  "中洲": { lat: 25.1235, lon: 121.4608 }
};

function setup() {
  // 設定全螢幕畫布
  canvas = createCanvas(windowWidth, windowHeight);
  
  // 初始化 Mappa 地圖，並將畫布疊加於地圖上方
  myMap = mappa.tileMap(mapOptions);
  myMap.overlay(canvas);
  
  // 呼叫自訂的非同步函數來取得資料
  fetchRainData();
}

function draw() {
  // 清除背景，讓底層的地圖得以顯示
  clear();
  
  // 設定文字樣式
  fill(255);
  stroke(0);
  strokeWeight(2);
  
  // 處理資料正在載入中的畫面
  if (isLoading) {
    textAlign(CENTER, CENTER);
    textSize(32);
    fill(200, 200, 255);
    text("即時雨量資料載入中...", width / 2, height / 2);
    return;
  }
  
  // 處理錯誤狀態的畫面
  if (errorMessage !== "") {
    textAlign(CENTER, CENTER);
    textSize(24);
    fill(255, 100, 100);
    text("資料取得失敗：" + errorMessage, width / 2, height / 2);
    return;
  }
  
  // 顯示資料來源標題
  textAlign(LEFT, TOP);
  textSize(24);
  fill(100, 200, 255);
  text("台北市即時雨量資訊 (OpenData API)", 20, 20);
  
  // 顯示詳細資料
  textSize(16);
  fill(255);
  
  if (mergedData.length > 0) {
    let hoveredStation = null;
    
    // 迴圈將每個測站繪製在地圖上
    for (let i = 0; i < mergedData.length; i++) {
      let st = mergedData[i];
      
      // 透過 Mappa 將真實經緯度轉換為畫布上的 X, Y 像素座標
      let pos = myMap.latLngToPixel(st.lat, st.lon);
      
      // 如果座標超出螢幕可視範圍，則跳過不畫以節省效能
      if (pos.x < -50 || pos.x > width + 50 || pos.y < -50 || pos.y > height + 50) {
        continue;
      }
      
      // 檢查滑鼠是否懸停在該圓點上 (以 15 像素為觸發半徑)
      let d = dist(mouseX, mouseY, pos.x, pos.y);
      if (d < 15) {
        hoveredStation = { st: st, pos: pos }; // 記錄被懸停的測站，留到最後畫
        
        // 滑鼠懸停時顯示較亮且較大的紅色圓點
        fill(255, 50, 50);
        stroke(255);
        strokeWeight(2);
        circle(pos.x, pos.y, 20);
      } else {
        // 一般狀態的紅色圓點
        fill(200, 0, 0, 150);
        noStroke();
        circle(pos.x, pos.y, 15);
      }
    }
    
    // 將 Tooltip 畫在所有點的上方，避免被其他圓點蓋住
    if (hoveredStation) {
      let st = hoveredStation.st;
      let pos = hoveredStation.pos;
      
      let infoText = `測站: ${st.name}\n雨量: ${st.rain} mm`;
      textSize(16);
      let boxWidth = textWidth(`測站: ${st.name}`) + 30; // 依據文字動態調整寬度
      let boxHeight = 50;
      
      // 畫出提示資訊的背景框
      fill(255, 255, 255, 230);
      stroke(0);
      strokeWeight(1);
      rect(pos.x + 15, pos.y - 25, boxWidth, boxHeight, 8);
      
      // 畫出提示資訊的文字
      fill(0);
      noStroke();
      textAlign(LEFT, CENTER);
      text(infoText, pos.x + 25, pos.y);
    }
  } else if (!isLoading && errorMessage === "") {
    text("無法從內建對照表中匹配到對應的測站經緯度...", 20, 70);
  }
}

// 當瀏覽器視窗改變大小時，重設全螢幕畫布
function windowResized() {
  resizeCanvas(windowWidth, windowHeight);
}

// 透過 Fetch API 與代理伺服器使用 GET 方法取得資料
async function fetchRainData() {
  try {
    // 將目的端 URL 進行編碼後接在 Proxy 後方
    const fetchUrl = proxyUrl + encodeURIComponent(targetApiUrl);
    
    // 呼叫「台北市 OpenData 雨量 API」
    const rainRes = await fetch(fetchUrl, { method: 'GET' });
    if (!rainRes.ok) throw new Error(`Rain API 錯誤: ${rainRes.status}`);
    
    // 解析取得的 JSON
    const rainDataRaw = await rainRes.json();
    
    // ----- 解析雨量資料結構 -----
    let stationList = [];
    rainData = rainDataRaw; // 備份原始資料
    
    if (Array.isArray(rainDataRaw)) {
      stationList = rainDataRaw;
    } else if (rainDataRaw.data && Array.isArray(rainDataRaw.data)) {
      stationList = rainDataRaw.data;
    } else {
      for (let key in rainDataRaw) {
        if (Array.isArray(rainDataRaw[key])) {
          stationList = rainDataRaw[key];
          break;
        }
      }
    }
    
    // ----- 合併資料：依據名稱從內建座標表尋找經緯度 -----
    mergedData = [];
    for (let i = 0; i < stationList.length; i++) {
      let station = stationList[i];
      let stName = station.stationName || station.StationName || station.name || "";
      let stRain = station.rain !== undefined ? station.rain : (station.Rain !== undefined ? station.Rain : "未知");
      
      if (stationCoords[stName]) {
        mergedData.push({
          name: stName,
          rain: stRain,
          lat: stationCoords[stName].lat,
          lon: stationCoords[stName].lon
        });
      }
    }
    
    // 資料取得完成，關閉載入中狀態
    isLoading = false;
    
  } catch (error) {
    console.error("Fetch API 發生錯誤:", error);
    errorMessage = error.message;
    isLoading = false;
  }
}
