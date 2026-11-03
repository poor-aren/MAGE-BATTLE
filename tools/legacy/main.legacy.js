var game;
var player1, player2;
var control1 = {
    up: Phaser.Keyboard.UP,
    down: Phaser.Keyboard.DOWN,
    left: Phaser.Keyboard.LEFT,
    right: Phaser.Keyboard.RIGHT,
    fire: Phaser.Keyboard.M,
};
var control2 = {
    up: Phaser.Keyboard.E,
    down: Phaser.Keyboard.D,
    left: Phaser.Keyboard.S,
    right: Phaser.Keyboard.F,
    fire: Phaser.Keyboard.Q,
};

var arenaHeight = 1400;
var arenaWidth = 1400;
var keyboard;
var tankSpeed = 180;
var rotationSpeed = 3;
var bulletDelay = 10;
var bulletSpeed = 250;
var bulletTTL = 20000;
var maxBullets = 10;
var bullets;
var isGameOver;
var tankScale = 2.0;
var maxHealth = 3;
var maxScore = 3;
var tileSize = 16;
var tilesX = Math.ceil(arenaWidth / tileSize);
var tilesY = Math.ceil(arenaHeight / tileSize);
var backgroundTiles;
var wallTilesKanan;
var wallTilesKiri;
var tintColor2 = 0x4444ff; // Warna biru untuk player 2
var wallTilesBawah;
var wallTilesAtas;
var cornerInnerTiles;
var voidTiles;
var cornerKananBawahTiles;
var cornerKiriBawahTiles;
var cornKananTiles;
var cornKiriTiles;
var edgeAtasKiriTiles;
var edgeAtasKananTiles;

var mapGrid;
var wallTypeGrid;
var gunSound;
var bounceSound;
var mqttClient;
var mqttConnected = false;



var mqttClient;
var mqttConnected = false;
var mqttBroker = "test.mosquitto.org";
var mqttPort = 8080; // WebSocket port
var mqttTopic = "player1";

// Virtual control state untuk ESP32
var esp32Controls = {
    up: false,
    down: false,
    left: false,
    right: false,
    fire: false,
    fireJustPressed: false
};

var esp32LastShootTime = 0;
var esp32ShootCooldown = 500; // 500ms cooldown untuk ESP32 shoot

// MQTT untuk Player 2
var mqttClient2;
var mqttConnected2 = false;
var mqttBroker2 = "test.mosquitto.org";
var mqttPort2 = 8080;
var mqttTopic2 = "player2";  // ✅ Topic berbeda

// Virtual control state untuk ESP32 Player 2
var esp32Controls2 = {
    up: false,
    down: false,
    left: false,
    right: false,
    fire: false,
    fireJustPressed: false
};

var esp32LastShootTime2 = 0;
var esp32ShootCooldown2 = 500;

var tileRules = {
    'floor': {
        left: ['floor', 'edgekiri'],
        right: ['floor', 'edgekanan'],
        up: ['floor'],
        down: ['floor']
    },
    'edgekanan': {
        left: ['floor'],
        up: ['edgekanan'],
        down: ['edgekanan']
    },
    'edgekiri': {
        right: ['floor'],
        up: ['edgekiri'],
        down: ['edgekiri']
    }
};

function canPlaceTile(tileType, i, j) {
    if (!tileRules[tileType]) return false;
    
    var rules = tileRules[tileType];
    
    if (i > 0 && wallTypeGrid[i-1][j] && wallTypeGrid[i-1][j] !== 'void') {
        var upNeighbor = wallTypeGrid[i-1][j];
        var upNeighborRules = tileRules[upNeighbor];
        
        if (!rules.up || !rules.up.includes(upNeighbor)) {
            return false;
        }
        if (!upNeighborRules.down || !upNeighborRules.down.includes(tileType)) {
            return false;
        }
    }
    
    if (i < tilesY - 1 && wallTypeGrid[i+1][j] && wallTypeGrid[i+1][j] !== 'void') {
        var downNeighbor = wallTypeGrid[i+1][j];
        var downNeighborRules = tileRules[downNeighbor];
        
        if (!rules.down || !rules.down.includes(downNeighbor)) {
            return false;
        }
        if (!downNeighborRules.up || !downNeighborRules.up.includes(tileType)) {
            return false;
        }
    }
    
    if (j > 0 && wallTypeGrid[i][j-1] && wallTypeGrid[i][j-1] !== 'void') {
        var leftNeighbor = wallTypeGrid[i][j-1];
        var leftNeighborRules = tileRules[leftNeighbor];
        
        if (!rules.left || !rules.left.includes(leftNeighbor)) {
            return false;
        }
        if (!leftNeighborRules.right || !leftNeighborRules.right.includes(tileType)) {
            return false;
        }
    }
    
    if (j < tilesX - 1 && wallTypeGrid[i][j+1] && wallTypeGrid[i][j+1] !== 'void') {
        var rightNeighbor = wallTypeGrid[i][j+1];
        var rightNeighborRules = tileRules[rightNeighbor];
        
        if (!rules.right || !rules.right.includes(rightNeighbor)) {
            return false;
        }
        if (!rightNeighborRules.left || !rightNeighborRules.left.includes(tileType)) {
            return false;
        }
    }
    
    return true;
}

function generateOrganicMap() {
    mapGrid = new Array(tilesY);
    for(var i = 0; i < tilesY; i++) {
        mapGrid[i] = new Array(tilesX);
        for(var j = 0; j < tilesX; j++) {
            mapGrid[i][j] = 0;
        }
    }
    
    var corridorWidth = 5;
    
    var startX = Math.floor(tilesX / 2);
    var startY = Math.floor(tilesY / 2);
    
    for(var w = 0; w < corridorWidth; w++) {
        for(var l = 0; l < corridorWidth; l++) {
            mapGrid[startY + w][startX + l] = 1;
        }
    }
    
    var paths = [{x: startX, y: startY, dir: -1}];
    var maxPaths = 100;
    var pathCount = 0;
    
    while(paths.length > 0 && pathCount < maxPaths) {
        var currentPath = paths.shift();
        var length = Math.floor(Math.random() * 20) + 12;
        var direction = Math.floor(Math.random() * 4);
        
        if(currentPath.dir !== -1) {
            var rand = Math.random();
            if(rand < 0.6) {
                direction = currentPath.dir;
            } else if(rand < 0.8) {
                direction = (currentPath.dir + 1) % 4;
            } else {
                direction = (currentPath.dir + 3) % 4;
            }
        }
        
        var x = currentPath.x;
        var y = currentPath.y;
        
        for(var step = 0; step < length; step++) {
            for(var w = 0; w < corridorWidth; w++) {
                for(var h = 0; h < corridorWidth; h++) {
                    var targetX = x;
                    var targetY = y;
                    
                    if(direction === 0) {
                        targetY = y - step;
                        targetX = x + w;
                        targetY = targetY + h;
                    } else if(direction === 1) {
                        targetX = x + step;
                        targetY = y + w;
                        targetX = targetX + h;
                    } else if(direction === 2) {
                        targetY = y + step;
                        targetX = x + w;
                        targetY = targetY + h;
                    } else {
                        targetX = x - step;
                        targetY = y + w;
                        targetX = targetX + h;
                    }
                    
                    if(targetX >= 5 && targetX < tilesX - 5 && targetY >= 5 && targetY < tilesY - 5) {
                        mapGrid[targetY][targetX] = 1;
                    }
                }
            }
            
            if(step > 6 && Math.random() < 0.3) {
                var branchX = x;
                var branchY = y;
                
                if(direction === 0 || direction === 2) {
                    branchY = direction === 0 ? y - step : y + step;
                } else {
                    branchX = direction === 1 ? x + step : x - step;
                }
                
                if(branchX >= 10 && branchX < tilesX - 10 && branchY >= 10 && branchY < tilesY - 10) {
                    paths.push({x: branchX, y: branchY, dir: direction});
                }
            }
        }
        
        if(direction === 0) y = y - length;
        else if(direction === 1) x = x + length;
        else if(direction === 2) y = y + length;
        else x = x - length;
        
        if(x >= 15 && x < tilesX - 15 && y >= 15 && y < tilesY - 15 && Math.random() < 0.75) {
            paths.push({x: x, y: y, dir: direction});
        }
        
        pathCount++;
    }
    
    for(var room = 0; room < 15; room++) {
        var roomX = Math.floor(Math.random() * (tilesX - 30)) + 15;
        var roomY = Math.floor(Math.random() * (tilesY - 30)) + 15;
        
        var hasFloorNearby = false;
        for(var di = -5; di <= 5; di++) {
            for(var dj = -5; dj <= 5; dj++) {
                if(roomY + di >= 0 && roomY + di < tilesY && roomX + dj >= 0 && roomX + dj < tilesX) {
                    if(mapGrid[roomY + di][roomX + dj] === 1) {
                        hasFloorNearby = true;
                        break;
                    }
                }
            }
            if(hasFloorNearby) break;
        }
        
        if(hasFloorNearby) {
            var roomW = Math.floor(Math.random() * 8) + 6;
            var roomH = Math.floor(Math.random() * 8) + 6;
            
            for(var i = roomY; i < Math.min(roomY + roomH, tilesY - 5); i++) {
                for(var j = roomX; j < Math.min(roomX + roomW, tilesX - 5); j++) {
                    mapGrid[i][j] = 1;
                }
            }
        }
    }
    
    var visited = new Array(tilesY);
    for(var i = 0; i < tilesY; i++) {
        visited[i] = new Array(tilesX);
        for(var j = 0; j < tilesX; j++) {
            visited[i][j] = false;
        }
    }
    
    var centerX = Math.floor(tilesX / 2);
    var centerY = Math.floor(tilesY / 2);
    var foundStart = false;
    var startX = centerX;
    var startY = centerY;
    
    for(var radius = 0; radius < Math.max(tilesX, tilesY) / 2 && !foundStart; radius++) {
        for(var i = centerY - radius; i <= centerY + radius && !foundStart; i++) {
            for(var j = centerX - radius; j <= centerX + radius && !foundStart; j++) {
                if(i >= 0 && i < tilesY && j >= 0 && j < tilesX) {
                    if(mapGrid[i][j] === 1) {
                        startX = j;
                        startY = i;
                        foundStart = true;
                    }
                }
            }
        }
    }
    
    var queue = [{x: startX, y: startY}];
    visited[startY][startX] = true;
    
    while(queue.length > 0) {
        var current = queue.shift();
        var dirs = [{x:0,y:-1}, {x:1,y:0}, {x:0,y:1}, {x:-1,y:0}];
        
        for(var d = 0; d < dirs.length; d++) {
            var nx = current.x + dirs[d].x;
            var ny = current.y + dirs[d].y;
            
            if(nx >= 0 && nx < tilesX && ny >= 0 && ny < tilesY) {
                if(!visited[ny][nx] && mapGrid[ny][nx] === 1) {
                    visited[ny][nx] = true;
                    queue.push({x: nx, y: ny});
                }
            }
        }
    }
    
    for(var i = 0; i < tilesY; i++) {
        for(var j = 0; j < tilesX; j++) {
            if(mapGrid[i][j] === 1 && !visited[i][j]) {
                mapGrid[i][j] = 0;
            }
        }
    }
}

function getRandomFloorTile() {
    var rand = Math.random();
    if (rand < 0.125) return 'floor1';
    else if (rand < 0.25) return 'floor2';
    else if (rand < 0.375) return 'floor3';
    else if (rand < 0.5) return 'floor4';
    else if (rand < 0.625) return 'floor5';
    else if (rand < 0.75) return 'floor6';
    else if (rand < 0.875) return 'floor7';
    else return 'floor8';
}

function isWall(i, j) {
    if(i < 0 || i >= tilesY || j < 0 || j >= tilesX) return true;
    return mapGrid[i][j] === 2;
}

function isFloor(i, j) {
    if(i < 0 || i >= tilesY || j < 0 || j >= tilesX) return false;
    return mapGrid[i][j] === 1;
}

function isVoid(i, j) {
    if(i < 0 || i >= tilesY || j < 0 || j >= tilesX) return true;
    return mapGrid[i][j] === 0;
}

function generateBackgroundTiles() {
    backgroundTiles = game.add.group();
    wallTilesKanan = game.add.group();
    wallTilesKiri = game.add.group();
    wallTilesBawah = game.add.group();
    wallTilesAtas = game.add.group();
    cornerInnerTiles = game.add.group();
    voidTiles = game.add.group();
    cornerKananBawahTiles = game.add.group();
    cornerKiriBawahTiles = game.add.group();
    edgeAtasKiriTiles = game.add.group();
    edgeAtasKananTiles = game.add.group();
    // cornKananTiles dan cornKiriTiles akan dibuat nanti di akhir!
    
    wallTypeGrid = new Array(tilesY);
    for(var i = 0; i < tilesY; i++) {
        wallTypeGrid[i] = new Array(tilesX);
        for(var j = 0; j < tilesX; j++) {
            wallTypeGrid[i][j] = null;
        }
    }
    
    for(var i = 0; i < tilesY; i++) {
        for(var j = 0; j < tilesX; j++) {
            if(mapGrid[i][j] === 0) {
                wallTypeGrid[i][j] = 'void';
            }
        }
    }
    
    for(var i = 0; i < tilesY; i++) {
        for(var j = 0; j < tilesX; j++) {
            if(mapGrid[i][j] === 1) {
                var tileName = getRandomFloorTile();
                var tile = backgroundTiles.create(
                    j * tileSize + tileSize/2, 
                    i * tileSize + tileSize/2, 
                    tileName
                );
                tile.anchor.set(0.5, 0.5);
                tile.width = tileSize;
                tile.height = tileSize;
                wallTypeGrid[i][j] = 'floor';
            }
        }
    }
    
    var cornerInnerPositions = [];
    
    for(var i = 0; i < tilesY; i++) {
        for(var j = 0; j < tilesX; j++) {
            if(mapGrid[i][j] === 0) {
                var hasFloorAbove = (i > 0 && mapGrid[i-1][j] === 1);
                var hasFloorLeft = (j > 0 && mapGrid[i][j-1] === 1);
                var hasVoidRight = (j >= tilesX - 1 || mapGrid[i][j+1] === 0);
                var hasVoidBelow = (i >= tilesY - 1 || mapGrid[i+1][j] === 0);
                
                if(hasFloorAbove && hasFloorLeft && hasVoidRight && hasVoidBelow) {
                    cornerInnerPositions.push({i: i, j: j, type: 'Cornerinnerkiriatas'});
                    continue;
                }
                
                hasFloorAbove = (i > 0 && mapGrid[i-1][j] === 1);
                var hasFloorRight = (j < tilesX - 1 && mapGrid[i][j+1] === 1);
                var hasVoidLeft = (j <= 0 || mapGrid[i][j-1] === 0);
                hasVoidBelow = (i >= tilesY - 1 || mapGrid[i+1][j] === 0);
                
                if(hasFloorAbove && hasFloorRight && hasVoidLeft && hasVoidBelow) {
                    cornerInnerPositions.push({i: i, j: j, type: 'Cornerinnerkananatas'});
                    continue;
                }
            }
        }
    }
    
    for(var c = 0; c < cornerInnerPositions.length; c++) {
        var corner = cornerInnerPositions[c];
        var cornerTile = cornerInnerTiles.create(
            corner.j * tileSize + tileSize/2,
            corner.i * tileSize + tileSize/2,
            corner.type
        );
        cornerTile.anchor.set(0.5, 0.5);
        cornerTile.width = tileSize;
        cornerTile.height = tileSize;
        
        game.physics.arcade.enable(cornerTile);
        cornerTile.body.immovable = true;
    }
    
    for(var i = 0; i < tilesY; i++) {
        for(var j = 0; j < tilesX; j++) {
            if(mapGrid[i][j] === 1) {
                if(j < tilesX - 1 && mapGrid[i][j+1] === 0) {
                    var isCornerPosition = false;
                    for(var c = 0; c < cornerInnerPositions.length; c++) {
                        if(cornerInnerPositions[c].i === i && cornerInnerPositions[c].j === j+1) {
                            isCornerPosition = true;
                            break;
                        }
                    }
                    
                    if(!isCornerPosition) {
                        var wallTile = wallTilesKanan.create(
                            (j+1) * tileSize + tileSize/2, 
                            i * tileSize + tileSize/2, 
                            'edgekanan'
                        );
                        wallTile.anchor.set(0.5, 0.5);
                        wallTile.width = tileSize;
                        wallTile.height = tileSize;
                        
                        game.physics.arcade.enable(wallTile);
                        wallTile.body.immovable = true;
                        wallTypeGrid[i][j+1] = 'edgekanan';
                    }
                }
            }
        }
    }
    
    for(var i = 0; i < tilesY; i++) {
        for(var j = 0; j < tilesX; j++) {
            if(mapGrid[i][j] === 1) {
                if(j > 0 && mapGrid[i][j-1] === 0) {
                    var isCornerPosition = false;
                    for(var c = 0; c < cornerInnerPositions.length; c++) {
                        if(cornerInnerPositions[c].i === i && cornerInnerPositions[c].j === j-1) {
                            isCornerPosition = true;
                            break;
                        }
                    }
                    
                    if(!isCornerPosition) {
                        var wallTile = wallTilesKiri.create(
                            (j-1) * tileSize + tileSize/2, 
                            i * tileSize + tileSize/2, 
                            'edgekiri'
                        );
                        wallTile.anchor.set(0.5, 0.5);
                        wallTile.width = tileSize;
                        wallTile.height = tileSize;
                        
                        game.physics.arcade.enable(wallTile);
                        wallTile.body.immovable = true;
                        wallTypeGrid[i][j-1] = 'edgekiri';
                    }
                }
            }
        }
    }
    
    for(var i = 0; i < tilesY; i++) {
        for(var j = 0; j < tilesX; j++) {
            if(mapGrid[i][j] === 1) {
                if(i < tilesY - 1 && mapGrid[i+1][j] === 0) {
                    var isCornerPosition = false;
                    for(var c = 0; c < cornerInnerPositions.length; c++) {
                        if(cornerInnerPositions[c].i === i+1 && cornerInnerPositions[c].j === j) {
                            isCornerPosition = true;
                            break;
                        }
                    }
                    
                    if(!isCornerPosition) {
                        var wallTile = wallTilesBawah.create(
                            j * tileSize + tileSize/2, 
                            (i+1) * tileSize + tileSize/2, 
                            'edgebawah'
                        );
                        wallTile.anchor.set(0.5, 0.5);
                        wallTile.width = tileSize;
                        wallTile.height = tileSize;
                        
                        game.physics.arcade.enable(wallTile);
                        wallTile.body.immovable = true;
                        wallTypeGrid[i+1][j] = 'edgebawah';
                    }
                }
            }
        }
    }
    
    for(var i = 0; i < tilesY; i++) {
        for(var j = 0; j < tilesX; j++) {
            if(mapGrid[i][j] === 1) {
                if(i > 0 && mapGrid[i-1][j] === 0) {
                    var isCornerPosition = false;
                    for(var c = 0; c < cornerInnerPositions.length; c++) {
                        if(cornerInnerPositions[c].i === i-1 && cornerInnerPositions[c].j === j) {
                            isCornerPosition = true;
                            break;
                        }
                    }
                    
                    if(!isCornerPosition) {
                        var wallTile = wallTilesAtas.create(
                            j * tileSize + tileSize/2, 
                            (i-1) * tileSize + tileSize/2, 
                            'edgeatas'
                        );
                        wallTile.anchor.set(0.5, 0.5);
                        wallTile.width = tileSize;
                        wallTile.height = tileSize;
                        
                        game.physics.arcade.enable(wallTile);
                        wallTile.body.immovable = true;
                        wallTypeGrid[i-1][j] = 'edgeatas';
                    }
                }
            }
        }
    }
    
    var cornerKananBawahCount = 0;
    for(var i = 0; i < tilesY; i++) {
        for(var j = 0; j < tilesX; j++) {
            if(mapGrid[i][j] === 1) {
                if(i < tilesY - 1 && j < tilesX - 1 && mapGrid[i+1][j+1] === 0) {
                    var leftTile = wallTypeGrid[i+1][j];
                    var hasValidLeft = (leftTile === 'edgebawah' || leftTile === 'Cornerinnerkiriatas' || leftTile === 'cornerkiribawah' || leftTile === 'edgeatas');
                    
                    var topTile = wallTypeGrid[i][j+1];
                    var hasValidTop = (topTile === 'edgekanan' || topTile === 'Cornerinnerkiriatas');
                    
                    if(hasValidLeft && hasValidTop) {
                        var isCornerPosition = false;
                        for(var c = 0; c < cornerInnerPositions.length; c++) {
                            if(cornerInnerPositions[c].i === i+1 && cornerInnerPositions[c].j === j+1) {
                                isCornerPosition = true;
                                break;
                            }
                        }
                        
                        if(!isCornerPosition) {
                            var cornerTile = cornerKananBawahTiles.create(
                                (j+1) * tileSize + tileSize/2,
                                (i+1) * tileSize + tileSize/2,
                                'cornerkananbawah'
                            );
                            cornerTile.anchor.set(0.5, 0.5);
                            cornerTile.width = tileSize;
                            cornerTile.height = tileSize;
                            
                            game.physics.arcade.enable(cornerTile);
                            cornerTile.body.immovable = true;
                            wallTypeGrid[i+1][j+1] = 'cornerkananbawah';
                            cornerKananBawahCount++;
                        }
                    }
                }
            }
        }
    }
    console.log('Corner Kanan Bawah created:', cornerKananBawahCount);
    
    for(var i = 0; i < tilesY; i++) {
        for(var j = 0; j < tilesX; j++) {
            if(mapGrid[i][j] === 0 && wallTypeGrid[i][j] === 'void') {
                var topTile = (i > 0) ? wallTypeGrid[i-1][j] : null;
                var leftTile = (j > 0) ? wallTypeGrid[i][j-1] : null;
                
                var hasValidTop = (topTile === 'Cornerinnerkiriatas' || topTile === 'edgekanan');
                var hasValidLeft = (leftTile === 'edgebawah' || leftTile === 'Cornerinnerkiriatas');
                
                if(hasValidTop && hasValidLeft) {
                    var cornerTile = cornerKananBawahTiles.create(
                        j * tileSize + tileSize/2,
                        i * tileSize + tileSize/2,
                        'cornerkananbawah'
                    );
                    cornerTile.anchor.set(0.5, 0.5);
                    cornerTile.width = tileSize;
                    cornerTile.height = tileSize;
                    
                    game.physics.arcade.enable(cornerTile);
                    cornerTile.body.immovable = true;
                    wallTypeGrid[i][j] = 'cornerkananbawah';
                    cornerKananBawahCount++;
                }
            }
        }
    }
    
    var cornerKiriBawahCount = 0;
    for(var i = 0; i < tilesY; i++) {
        for(var j = 0; j < tilesX; j++) {
            if(mapGrid[i][j] === 1) {
                if(i < tilesY - 1 && j > 0 && mapGrid[i+1][j-1] === 0) {
                    var rightTile = wallTypeGrid[i+1][j];
                    var hasValidRight = (rightTile === 'edgebawah' || rightTile === 'Cornerinnerkananatas' || rightTile === 'cornerkananbawah' || rightTile === 'edgeatas');
                    
                    var topTile = wallTypeGrid[i][j-1];
                    var hasValidTop = (topTile === 'edgekiri' || topTile === 'Cornerinnerkananatas');
                    
                    if(hasValidRight && hasValidTop) {
                        var isCornerPosition = false;
                        for(var c = 0; c < cornerInnerPositions.length; c++) {
                            if(cornerInnerPositions[c].i === i+1 && cornerInnerPositions[c].j === j-1) {
                                isCornerPosition = true;
                                break;
                            }
                        }
                        
                        if(!isCornerPosition) {
                            var cornerTile = cornerKiriBawahTiles.create(
                                (j-1) * tileSize + tileSize/2,
                                (i+1) * tileSize + tileSize/2,
                                'cornerkiribawah'
                            );
                            cornerTile.anchor.set(0.5, 0.5);
                            cornerTile.width = tileSize;
                            cornerTile.height = tileSize;
                            
                            game.physics.arcade.enable(cornerTile);
                            cornerTile.body.immovable = true;
                            wallTypeGrid[i+1][j-1] = 'cornerkiribawah';
                            cornerKiriBawahCount++;
                        }
                    }
                }
            }
        }
    }
    console.log('Corner Kiri Bawah created:', cornerKiriBawahCount);
    
    for(var i = 0; i < tilesY; i++) {
        for(var j = 0; j < tilesX; j++) {
            if(mapGrid[i][j] === 0 && wallTypeGrid[i][j] === 'void') {
                var topTile = (i > 0) ? wallTypeGrid[i-1][j] : null;
                var rightTile = (j < tilesX - 1) ? wallTypeGrid[i][j+1] : null;
                
                var hasValidTop = (topTile === 'Cornerinnerkananatas' || topTile === 'edgekiri');
                var hasValidRight = (rightTile === 'edgebawah' || rightTile === 'Cornerinnerkananatas');
                
                if(hasValidTop && hasValidRight) {
                    var cornerTile = cornerKiriBawahTiles.create(
                        j * tileSize + tileSize/2,
                        i * tileSize + tileSize/2,
                        'cornerkiribawah'
                    );
                    cornerTile.anchor.set(0.5, 0.5);
                    cornerTile.width = tileSize;
                    cornerTile.height = tileSize;
                    
                    game.physics.arcade.enable(cornerTile);
                    cornerTile.body.immovable = true;
                    wallTypeGrid[i][j] = 'cornerkiribawah';
                    cornerKiriBawahCount++;
                }
            }
        }
    }
    
    var edgeAtasKananCount = 0;
    for(var i = 0; i < tilesY; i++) {
        for(var j = 0; j < tilesX; j++) {
            if(mapGrid[i][j] === 0) {
                var topTile = (i > 0) ? wallTypeGrid[i-1][j] : null;
                var bottomTile = (i < tilesY - 1) ? wallTypeGrid[i+1][j] : null;
                
                if(topTile === 'edgekiri' && bottomTile === 'floor') {
                    var edgeTile = edgeAtasKananTiles.create(
                        j * tileSize + tileSize/2,
                        i * tileSize + tileSize/2,
                        'edgeataskanan'
                    );
                    edgeTile.anchor.set(0.5, 0.5);
                    edgeTile.width = tileSize;
                    edgeTile.height = tileSize;
                    
                    game.physics.arcade.enable(edgeTile);
                    edgeTile.body.immovable = true;
                    wallTypeGrid[i][j] = 'edgeataskanan';
                    edgeAtasKananCount++;
                }
            }
        }
    }
    console.log('Edge Atas Kanan created:', edgeAtasKananCount);
    
    var edgeAtasKiriCount = 0;
    for(var i = 0; i < tilesY; i++) {
        for(var j = 0; j < tilesX; j++) {
            if(mapGrid[i][j] === 0) {
                var topTile = (i > 0) ? wallTypeGrid[i-1][j] : null;
                var bottomTile = (i < tilesY - 1) ? wallTypeGrid[i+1][j] : null;
                
                if(topTile === 'edgekanan' && bottomTile === 'floor') {
                    var edgeTile = edgeAtasKiriTiles.create(
                        j * tileSize + tileSize/2,
                        i * tileSize + tileSize/2,
                        'edgeataskiri'
                    );
                    edgeTile.anchor.set(0.5, 0.5);
                    edgeTile.width = tileSize;
                    edgeTile.height = tileSize;
                    
                    game.physics.arcade.enable(edgeTile);
                    edgeTile.body.immovable = true;
                    wallTypeGrid[i][j] = 'edgeataskiri';
                    edgeAtasKiriCount++;
                }
            }
        }
    }
    console.log('Edge Atas Kiri created:', edgeAtasKiriCount);
    
    // Buat cornKiriTiles dan cornKananTiles di AKHIR agar di layer paling atas!
    cornKiriTiles = game.add.group();
    cornKananTiles = game.add.group();
    
    // Helper function untuk cek apakah ada tile tertentu di posisi [i][j]
    function hasTileAtPosition(group, i, j) {
        if(!group) return false;
        var targetX = j * tileSize + tileSize/2;
        var targetY = i * tileSize + tileSize/2;
        var found = false;
        group.forEach(function(tile) {
            if(tile.x === targetX && tile.y === targetY) {
                found = true;
            }
        });
        return found;
    }
    
    var cornKananCount = 0;
    for(var i = 0; i < tilesY; i++) {
        for(var j = 0; j < tilesX; j++) {
            // Cek tile di KIRI
            var hasValidLeft = false;
            if(j > 0) {
                hasValidLeft = (
                    hasTileAtPosition(wallTilesAtas, i, j-1) ||
                    hasTileAtPosition(edgeAtasKiriTiles, i, j-1)
                );
            }
            
            // Cek tile di BAWAH
            var hasValidBottom = false;
            if(i < tilesY - 1) {
                hasValidBottom = (
                    hasTileAtPosition(wallTilesAtas, i+1, j) ||
                    hasTileAtPosition(edgeAtasKiriTiles, i+1, j) ||
                    hasTileAtPosition(edgeAtasKananTiles, i+1, j) ||
                    hasTileAtPosition(wallTilesKanan, i+1, j)
                );
            }
            
            if(hasValidLeft && hasValidBottom) {
                var cornTile = cornKananTiles.create(
                    j * tileSize + tileSize/2,
                    i * tileSize + tileSize/2,
                    'cornkanan'
                );
                cornTile.anchor.set(0.5, 0.5);
                cornTile.width = tileSize;
                cornTile.height = tileSize;
                
                game.physics.arcade.enable(cornTile);
                cornTile.body.immovable = true;
                cornKananCount++;
            }
        }
    }
    console.log('Corn Kanan created:', cornKananCount);
    
    var cornKiriCount = 0;
    for(var i = 0; i < tilesY; i++) {
        for(var j = 0; j < tilesX; j++) {
            // Cek tile di KANAN
            var hasValidRight = false;
            if(j < tilesX - 1) {
                hasValidRight = (
                    hasTileAtPosition(wallTilesAtas, i, j+1) ||
                    hasTileAtPosition(edgeAtasKananTiles, i, j+1)
                );
            }
            
            // Cek tile di BAWAH
            var hasValidBottom = false;
            if(i < tilesY - 1) {
                hasValidBottom = (
                    hasTileAtPosition(wallTilesAtas, i+1, j) ||
                    hasTileAtPosition(edgeAtasKiriTiles, i+1, j) ||
                    hasTileAtPosition(edgeAtasKananTiles, i+1, j) ||
                    hasTileAtPosition(wallTilesKiri, i+1, j)
                );
            }
            
            if(hasValidRight && hasValidBottom) {
                var cornTile = cornKiriTiles.create(
                    j * tileSize + tileSize/2,
                    i * tileSize + tileSize/2,
                    'cornkiri'
                );
                cornTile.anchor.set(0.5, 0.5);
                cornTile.width = tileSize;
                cornTile.height = tileSize;
                
                game.physics.arcade.enable(cornTile);
                cornTile.body.immovable = true;
                cornKiriCount++;
            }
        }
    }
    console.log('Corn Kiri created:', cornKiriCount);
    for(var i = 0; i < tilesY; i++) {
        for(var j = 0; j < tilesX; j++) {
            var leftTile = (j > 0) ? wallTypeGrid[i][j-1] : null;
            var bottomTile = (i < tilesY - 1) ? wallTypeGrid[i+1][j] : null;
            
            var hasValidLeft = (leftTile === 'edgeatas' || leftTile === 'edgeataskiri');
            var hasValidBottom = (bottomTile === 'edgeatas' || bottomTile === 'edgeataskiri' || bottomTile === 'edgeataskanan' || bottomTile === 'edgekanan');
            
            if(hasValidLeft && hasValidBottom) {
                var cornTile = cornKananTiles.create(
                    j * tileSize + tileSize/2,
                    i * tileSize + tileSize/2,
                    'cornkanan'
                );
                cornTile.anchor.set(0.5, 0.5);
                cornTile.width = tileSize;
                cornTile.height = tileSize;
                
                game.physics.arcade.enable(cornTile);
                cornTile.body.immovable = true;
                cornKananCount++;
            }
        }
    }
    console.log('Corn Kanan created:', cornKananCount);
    
    var cornKiriCount = 0;
    for(var i = 0; i < tilesY; i++) {
        for(var j = 0; j < tilesX; j++) {
            var rightTile = (j < tilesX - 1) ? wallTypeGrid[i][j+1] : null;
            var bottomTile = (i < tilesY - 1) ? wallTypeGrid[i+1][j] : null;
            
            var hasValidRight = (rightTile === 'edgeatas' || rightTile === 'edgeataskanan');
            var hasValidBottom = (bottomTile === 'edgeatas' || bottomTile === 'edgeataskiri' || bottomTile === 'edgeataskanan' || bottomTile === 'edgekiri');
            
            if(hasValidRight && hasValidBottom) {
                var cornTile = cornKiriTiles.create(
                    j * tileSize + tileSize/2,
                    i * tileSize + tileSize/2,
                    'cornkiri'
                );
                cornTile.anchor.set(0.5, 0.5);
                cornTile.width = tileSize;
                cornTile.height = tileSize;
                
                game.physics.arcade.enable(cornTile);
                cornTile.body.immovable = true;
                cornKiriCount++;
            }
        }
    }
    console.log('Corn Kiri created:', cornKiriCount);
}

function findSafeSpawnPosition(preferredX, preferredY, searchRadius) {
    var floorTiles = [];
    for(var i = 0; i < tilesY; i++) {
        for(var j = 0; j < tilesX; j++) {
            if(mapGrid[i][j] === 1) {
                var hasSpace = true;
                for(var di = -3; di <= 3; di++) {
                    for(var dj = -3; dj <= 3; dj++) {
                        var checkY = i + di;
                        var checkX = j + dj;
                        if(checkY >= 0 && checkY < tilesY && checkX >= 0 && checkX < tilesX) {
                            if(mapGrid[checkY][checkX] !== 1) {
                                hasSpace = false;
                                break;
                            }
                        }
                    }
                    if(!hasSpace) break;
                }
                
                if(hasSpace) {
                    var dx = j * tileSize - preferredX;
                    var dy = i * tileSize - preferredY;
                    var distance = Math.sqrt(dx * dx + dy * dy);
                    floorTiles.push({x: j * tileSize + tileSize/2, y: i * tileSize + tileSize/2, dist: distance});
                }
            }
        }
    }
    
    if(floorTiles.length === 0) {
        return {x: arenaWidth/2, y: arenaHeight/2};
    }
    
    floorTiles.sort(function(a, b) {
        return a.dist - b.dist;
    });
    
    var selected = Math.floor(Math.random() * Math.min(10, floorTiles.length));
    return {x: floorTiles[selected].x, y: floorTiles[selected].y};
}

function captureKeys(controls) {
    keyboard.addKeyCapture(controls.up);
    keyboard.addKeyCapture(controls.down);
    keyboard.addKeyCapture(controls.left);
    keyboard.addKeyCapture(controls.right);
    keyboard.addKeyCapture(controls.fire);
}

function createTank(player, x, y, sprite, isPlayerOne) {
    player = game.add.sprite(x, y, 'idle1');
    game.physics.arcade.enable(player);
    player.body.collideWorldBounds = true;
    player.anchor.set(0.5, 0.5);
    player.scale.setTo(tankScale, tankScale);
    player.isPlayerOne = isPlayerOne;
    
    // JANGAN PAKAI ROTATION
    player.angle = 0;
    
    // Tint untuk player 2
    if(!isPlayerOne) {
        player.tint = tintColor2;
    }
    
    // Set properti animasi - SEMUA HARUS ANGKA!
    player.currentDirection = 'down';
    player.animationFrame = 0;
    player.animationTimer = 0; // ✅ INI HARUS 0, BUKAN undefined!
    player.animationSpeed = 250;
    player.idleSpeed = 500;
    player.isShooting = false;
    player.shootingTimer = 0;
    player.isDying = false;
    
    return player;
}

function updatePlayerAnimation(player) {
    // Handle shooting animation
    if(player.isShooting) {
        player.shootingTimer++;
        if(player.shootingTimer >= 10) {
            player.isShooting = false;
            player.shootingTimer = 0;
        }
        return;
    }
    
    var isMoving = (Math.abs(player.body.velocity.x) > 0 || Math.abs(player.body.velocity.y) > 0);
    
    if(isMoving) {
        // Update counter
        player.animationTimer++;
        
        // CEK: Udah 8 frame belum? (~133ms @ 60fps) - LEBIH CEPAT!
        if(player.animationTimer >= 8) {
            player.animationTimer = 0;
            player.animationFrame = (player.animationFrame + 1) % 4;
        }
        
        // LOAD texture sesuai direction dan frame
        // Untuk diagonal, pakai animasi left/right
        var frameName;
        var baseDirection = player.currentDirection;
        
        // Map diagonal ke animasi left/right
        if(baseDirection === 'right-up' || baseDirection === 'right-down') {
            baseDirection = 'right';
        } else if(baseDirection === 'left-up' || baseDirection === 'left-down') {
            baseDirection = 'left';
        }
        
        switch(baseDirection) {
            case 'up':
                frameName = 'runup' + (player.animationFrame + 1);
                break;
            case 'down':
                frameName = 'rundown' + (player.animationFrame + 1);
                break;
            case 'left':
                frameName = 'runleft' + (player.animationFrame + 1);
                break;
            case 'right':
                frameName = 'runright' + (player.animationFrame + 1);
                break;
        }
        
        // CEK apakah texture ada sebelum di-load (FIX HITAM/HIJAU)
        if(game.cache.checkImageKey(frameName)) {
            player.loadTexture(frameName);
        }
        
    } else {
        // IDLE animation
        player.animationTimer++;
        
        if(player.animationTimer >= 20) {
            player.animationTimer = 0;
            player.animationFrame = (player.animationFrame + 1) % 2;
        }
        
        var idleFrame = 'idle' + (player.animationFrame + 1);
        
        // CEK apakah texture ada sebelum di-load (FIX HITAM/HIJAU)
        if(game.cache.checkImageKey(idleFrame)) {
            player.loadTexture(idleFrame);
        }
    }
    
    // Reapply tint
    if(!player.isPlayerOne) {
        player.tint = tintColor2;
    }
}



function updatePlayerPosition(player) {
    stopPlayer(player);
    if(!isGameOver) {
        manualControlPosition(player, player.controls, player.bullets);
    }
}

function playShootAnimation(player) {
    player.isShooting = true;
    player.shootingTimer = 0;
    
    var shootSprite;
    var baseDirection = player.currentDirection;
    
    // Map diagonal ke animasi left/right untuk shooting
    if(baseDirection === 'right-up' || baseDirection === 'right-down') {
        baseDirection = 'right';
    } else if(baseDirection === 'left-up' || baseDirection === 'left-down') {
        baseDirection = 'left';
    }
    
    switch(baseDirection) {
        case 'up':
            shootSprite = 'shootup';
            break;
        case 'down':
            shootSprite = 'shootdown';
            break;
        case 'left':
            shootSprite = 'shootleft';
            break;
        case 'right':
            shootSprite = 'shootright';
            break;
        default:
            shootSprite = 'shootdown';
    }
    
    player.loadTexture(shootSprite);
    
    // Reapply tint untuk player 2
    if(!player.isPlayerOne) {
        player.tint = tintColor2;
    }
}

function createBullet(x, y, angle, isPlayerOne) {
    // Play shooting animation
    var shooter = isPlayerOne ? player1 : player2;
    playShootAnimation(shooter);
    
    var newBullet = bullets.create(x, y, 'bullet');
    newBullet.body.collideWorldBounds = true;
    newBullet.anchor.set(0.5, 0.5);
    newBullet.body.velocity = game.physics.arcade.velocityFromAngle(angle, bulletSpeed);
    newBullet.angle = angle;
    newBullet.ttl = new Date().getTime() + bulletTTL;
    newBullet.isPlayerOne = isPlayerOne;
    isPlayerOne ? player1.bullets++ : player2.bullets++;
    if(gunSound) gunSound.play();
}

function playDeathAnimation(player, callback) {
    player.isDying = true;
    var deathFrame = 0;
    
    var deathAnim = game.time.events.repeat(200, 3, function() {
        deathFrame++;
        player.loadTexture('dead' + deathFrame);
        
        // Reapply tint untuk player 2
        if(!player.isPlayerOne) {
            player.tint = tintColor2;
        }
        
        if(deathFrame >= 3 && callback) {
            callback();
        }
    });
}


function bulletCollided(bullet, wall) {
    var angle = Phaser.Math.radToDeg(bullet.body.angle);
    if(bullet.body.touching.up) {
        angle = -angle;
    }
    if(bullet.body.touching.down) {
        angle = -angle;
    }
    if(bullet.body.touching.left) {
        angle = angle > 0 ? 180 - angle : -180 - angle;
    }
    if(bullet.body.touching.right) {
        angle = angle > 0 ? 180 - angle : -180 - angle;
    }
    bullet.body.velocity = game.physics.arcade.velocityFromAngle(angle, bulletSpeed);
    if(bounceSound) bounceSound.play();
}

function killBullets(bullet) {
    if(!bullet) return;
    var currTime = new Date().getTime();
    if(currTime > bullet.ttl) {
        bullet.isPlayerOne ? player1.bullets-- : player2.bullets--;
        bullet.destroy();
    }
}

function displayScore(isPlayerOne) {
    document.getElementById('restartScreen').classList.add('active');
    document.getElementById('score1').innerHTML = player1.score;
    document.getElementById('score2').innerHTML = player2.score;
    document.getElementById('winner').innerHTML = isPlayerOne ? 'II' : 'I';
}

function updateHealthDisplay() {
    var health1Container = document.getElementById('health1');
    var health2Container = document.getElementById('health2');
    
    var hearts1 = health1Container.querySelectorAll('.heart');
    var hearts2 = health2Container.querySelectorAll('.heart');
    
    for(var i = 0; i < hearts1.length; i++) {
        if(i < player1.health) {
            hearts1[i].classList.remove('lost');
        } else {
            hearts1[i].classList.add('lost');
        }
    }
    
    for(var i = 0; i < hearts2.length; i++) {
        if(i < player2.health) {
            hearts2[i].classList.remove('lost');
        } else {
            hearts2[i].classList.add('lost');
        }
    }
}

function damageEffect(player) {
    var damageOverlay = game.add.graphics(0, 0);
    damageOverlay.beginFill(0xff0000, 0.5);
    damageOverlay.drawRect(player.x - 20, player.y - 20, 40, 40);
    damageOverlay.endFill();
    
    var shakeTween = game.add.tween(player);
    shakeTween.to({ x: player.x + 3 }, 50, Phaser.Easing.Linear.None, true, 0, 0, true);
    shakeTween.onComplete.add(function() {
        var shakeTween2 = game.add.tween(player);
        shakeTween2.to({ x: player.x - 3 }, 50, Phaser.Easing.Linear.None, true, 0, 0, true);
    });
    
    game.time.events.add(200, function() {
        damageOverlay.destroy();
    });
}

function showGameOver() {
    var winner = player1.score >= maxScore ? 'I' : 'II';
    document.getElementById('gameOverScreen').classList.add('active');
    document.getElementById('finalWinner').innerHTML = winner;
    document.getElementById('finalScore1').innerHTML = player1.score;
    document.getElementById('finalScore2').innerHTML = player2.score;
}

function stopPlayer(player) {
    player.body.velocity.x = 0;
    player.body.velocity.y = 0;
    player.body.angularVelocity = 0;
}

function gameOver(player, bullet) {
    player.health--;
    damageEffect(player);
    updateHealthDisplay();
    
    bullet.isPlayerOne ? player1.bullets-- : player2.bullets--;
    bullet.destroy();
    
    if(player.health <= 0) {
        stopPlayer(player1);
        stopPlayer(player2);
        bullets.exists = false;
        isGameOver = true;
        
        // Play death animation
        playDeathAnimation(player, function() {
            player.isPlayerOne ? player2.score++ : player1.score++;
            
            if(player1.score >= maxScore || player2.score >= maxScore) {
                showGameOver();
            } else {
                displayScore(player.isPlayerOne);
            }
        });
    }
}

function initMQTT() {
    console.log('Initializing MQTT...');
    
    // Load Paho MQTT library
    var script = document.createElement('script');
    script.src = 'https://cdnjs.cloudflare.com/ajax/libs/paho-mqtt/1.0.1/mqttws31.min.js';
    script.onload = function() {
        connectMQTT();
    };
    document.head.appendChild(script);
}

function connectMQTT() {
    try {
        // Generate random client ID
        var clientId = "MageDuel_" + Math.random().toString(16).substr(2, 8);
        
        // Create MQTT client (WebSocket)
        mqttClient = new Paho.MQTT.Client(mqttBroker, mqttPort, clientId);
        
        // Set callback handlers
        mqttClient.onConnectionLost = onMQTTConnectionLost;
        mqttClient.onMessageArrived = onMQTTMessageArrived;
        
        // Connect options
        var options = {
            timeout: 3,
            onSuccess: onMQTTConnect,
            onFailure: onMQTTConnectFail
        };
        
        console.log('Connecting to MQTT broker:', mqttBroker);
        mqttClient.connect(options);
        
    } catch(e) {
        console.error('MQTT initialization error:', e);
    }
}

function connectMQTT2() {
    try {
        var clientId = "MageDuel_P2_" + Math.random().toString(16).substr(2, 8);
        
        mqttClient2 = new Paho.MQTT.Client(mqttBroker2, mqttPort2, clientId);
        
        mqttClient2.onConnectionLost = onMQTTConnectionLost2;
        mqttClient2.onMessageArrived = onMQTTMessageArrived2;
        
        var options = {
            timeout: 3,
            onSuccess: onMQTTConnect2,
            onFailure: onMQTTConnectFail2
        };
        
        console.log('🔵 Player 2 - Connecting to MQTT:', mqttBroker2);
        mqttClient2.connect(options);
        
    } catch(e) {
        console.error('🔵 Player 2 - MQTT error:', e);
    }
}

function onMQTTConnect2() {
    console.log('✅ Player 2 - MQTT Connected!');
    mqttConnected2 = true;
    mqttClient2.subscribe(mqttTopic2);
    console.log('🔵 Player 2 - Subscribed to:', mqttTopic2);
}

function onMQTTConnectFail2(error) {
    console.log('❌ Player 2 - Connection failed:', error.errorMessage);
    mqttConnected2 = false;
    setTimeout(function() {
        console.log('🔵 Player 2 - Retrying...');
        connectMQTT2();
    }, 5000);
}

function onMQTTConnectionLost2(response) {
    mqttConnected2 = false;
    console.log('⚠️ Player 2 - Connection lost:', response.errorMessage);
    setTimeout(function() {
        console.log('🔵 Player 2 - Reconnecting...');
        connectMQTT2();
    }, 3000);
}

function onMQTTMessageArrived2(message) {
    var payload = message.payloadString.trim();
    console.log('🔵 Player 2 MQTT:', payload);
    
    // Reset all controls
    esp32Controls2.up = false;
    esp32Controls2.down = false;
    esp32Controls2.left = false;
    esp32Controls2.right = false;
    
    switch(payload) {
        case 'UP':
            esp32Controls2.up = true;
            break;
        case 'DOWN':
            esp32Controls2.down = true;
            break;
        case 'LEFT':
            esp32Controls2.left = true;
            break;
        case 'RIGHT':
            esp32Controls2.right = true;
            break;
        case 'RIGHT-UP':
            esp32Controls2.right = true;
            esp32Controls2.up = true;
            console.log('🔵 Diagonal: RIGHT-UP');
            break;
        case 'LEFT-UP':
            esp32Controls2.left = true;
            esp32Controls2.up = true;
            console.log('🔵 Diagonal: LEFT-UP');
            break;
        case 'RIGHT-DOWN':
            esp32Controls2.right = true;
            esp32Controls2.down = true;
            console.log('🔵 Diagonal: RIGHT-DOWN');
            break;
        case 'LEFT-DOWN':
            esp32Controls2.left = true;
            esp32Controls2.down = true;
            console.log('🔵 Diagonal: LEFT-DOWN');
            break;
        case 'SHOOT':
            var currentTime = Date.now();
            if(currentTime - esp32LastShootTime2 > esp32ShootCooldown2) {
                esp32Controls2.fire = true;
                esp32Controls2.fireJustPressed = true;
                esp32LastShootTime2 = currentTime;
                console.log('🔵🔫 Player 2 SHOOT!');
            }
            break;
        case 'CENTER':
            console.log('🔵 CENTER');
            break;
        case 'CONNECTED':
            console.log('✅ Player 2 Controller Connected!');
            break;
    }
}

function onMQTTConnect() {
    console.log('✓ MQTT Connected!');
    mqttConnected = true;
    
    // Subscribe to topic
    mqttClient.subscribe(mqttTopic);
    console.log('Subscribed to topic:', mqttTopic);
}

function onMQTTConnectFail(error) {
    console.log('✗ MQTT Connection failed:', error.errorMessage);
    mqttConnected = false;
    
    // Retry after 5 seconds
    setTimeout(function() {
        console.log('Retrying MQTT connection...');
        connectMQTT();
    }, 5000);
}

function onMQTTConnectionLost(response) {
    mqttConnected = false;
    console.log('MQTT Connection lost:', response.errorMessage);
    
    // Auto reconnect
    setTimeout(function() {
        console.log('Attempting to reconnect...');
        connectMQTT();
    }, 3000);
}

function onMQTTMessageArrived(message) {
    var payload = message.payloadString.trim();
    console.log('MQTT Message:', payload);
    
    // Reset all controls first
    esp32Controls.up = false;
    esp32Controls.down = false;
    esp32Controls.left = false;
    esp32Controls.right = false;
    
    // Parse command - Support 8 directions!
    switch(payload) {
        // 4 Arah Lurus
        case 'UP':
            esp32Controls.up = true;
            break;
        case 'DOWN':
            esp32Controls.down = true;
            break;
        case 'LEFT':
            esp32Controls.left = true;
            break;
        case 'RIGHT':
            esp32Controls.right = true;
            break;
            
        // 4 Arah Diagonal (BARU!)
        case 'RIGHT-UP':
            esp32Controls.right = true;
            esp32Controls.up = true;
            console.log('📐 Diagonal: RIGHT-UP');
            break;
        case 'LEFT-UP':
            esp32Controls.left = true;
            esp32Controls.up = true;
            console.log('📐 Diagonal: LEFT-UP');
            break;
        case 'RIGHT-DOWN':
            esp32Controls.right = true;
            esp32Controls.down = true;
            console.log('📐 Diagonal: RIGHT-DOWN');
            break;
        case 'LEFT-DOWN':
            esp32Controls.left = true;
            esp32Controls.down = true;
            console.log('📐 Diagonal: LEFT-DOWN');
            break;
            
        case 'SHOOT':
            // Cek cooldown untuk prevent spam
            var currentTime = Date.now();
            if(currentTime - esp32LastShootTime > esp32ShootCooldown) {
                esp32Controls.fire = true;
                esp32Controls.fireJustPressed = true;
                esp32LastShootTime = currentTime;
                console.log('🔫 ESP32 SHOOT triggered!');
            } else {
                console.log('⚠ Shoot on cooldown');
            }
            break;
        case 'CENTER':
            // Do nothing, all controls already false
            console.log('🎯 CENTER - Stop moving');
            break;
        case 'CONNECTED':
            console.log('✅ ESP32 Controller Connected!');
            break;
        default:
            console.log('⚠ Unknown command:', payload);
    }
}

function startGame() {
    document.getElementById('landingPage').classList.add('hidden');
    document.getElementById('gameContainer').classList.add('active');
    
    // Initialize MQTT untuk KEDUA player
    if(!mqttConnected) {
        initMQTT();  // Player 1
    }
    if(!mqttConnected2) {
        connectMQTT2();  // ✅ Player 2
    }
    
    game = new Phaser.Game(arenaWidth, arenaHeight, Phaser.CANVAS, "arena", {
        preload: preload,
        create: create,
        update: update,
    }, false, true);
}

function preload() {
    game.load.image('floor1', 'assets/floor1.png');
    game.load.image('floor2', 'assets/floor2.png');
    game.load.image('floor3', 'assets/floor3.png');
    game.load.image('floor4', 'assets/floor4.png');
    game.load.image('floor5', 'assets/floor5.png');
    game.load.image('floor6', 'assets/floor6.png');
    game.load.image('floor7', 'assets/floor7.png');
    game.load.image('floor8', 'assets/floor8.png');
    
    game.load.image('edgekanan', 'assets/edgekanan.png');
    game.load.image('edgekiri', 'assets/edgekiri.png');
    game.load.image('edgebawah', 'assets/edgebawah.png');
    game.load.image('edgeatas', 'assets/edgeatas.png');
    
    game.load.image('Cornerinnerkiriatas', 'assets/Cornerinnerkiriatas.png');
    game.load.image('Cornerinnerkananatas', 'assets/Cornerinnerkananatas.png');
    
    game.load.image('cornerkananbawah', 'assets/cornerkananbawah.png');
    game.load.image('cornerkiribawah', 'assets/cornerkiribawah.png');
    
    game.load.image('cornkanan', 'assets/cornkanan.png');
    game.load.image('cornkiri', 'assets/cornkiri.png');
    
    game.load.image('edgeataskanan', 'assets/edgeataskanan.png');
    game.load.image('edgeataskiri', 'assets/edgeataskiri.png');
    
    // CHARACTER SPRITES - sesuai nama file asli
    game.load.image('idle1', 'assets/idle1.png');
    game.load.image('idle2', 'assets/idle2.png');
    
    game.load.image('rundown1', 'assets/rundown1.png');
    game.load.image('rundown2', 'assets/rundown2.png');
    game.load.image('rundown3', 'assets/rundown3.png');
    game.load.image('rundown4', 'assets/rundown4.png');
    
    game.load.image('runup1', 'assets/runup1.png');
    game.load.image('runup2', 'assets/runup2.png');
    game.load.image('runup3', 'assets/runup3.png');
    game.load.image('runup4', 'assets/runup4.png');
    
    game.load.image('runright1', 'assets/runright1.png');
    game.load.image('runright2', 'assets/runright2.png');
    game.load.image('runright3', 'assets/runright3.png');
    game.load.image('runright4', 'assets/runright4.png');
    
    game.load.image('runleft1', 'assets/runleft1.png');
    game.load.image('runleft2', 'assets/runleft2.png');
    game.load.image('runleft3', 'assets/runleft3.png');
    game.load.image('runleft4', 'assets/runleft4.png');
    
    game.load.image('dead1', 'assets/dead1.png');
    game.load.image('dead2', 'assets/dead2.png');
    game.load.image('dead3', 'assets/dead3.png');
    
    game.load.image('shootup', 'assets/shootup.png');
    game.load.image('shootdown', 'assets/shootdown.png');
    game.load.image('shootright', 'assets/shootright.png');
    game.load.image('shootleft', 'assets/shootleft.png');
    
    game.load.image('bullet', 'assets/bullet.png');
    game.load.audio('gun', 'assets/gun.mp3');
    game.load.audio('bounce', 'assets/bounce.mp3');
    console.log('Assets loaded!');
}

function create() {
    game.stage.backgroundColor = "#493743";
    game.physics.startSystem(Phaser.Physics.ARCADE);

    generateOrganicMap();
    generateBackgroundTiles();

    bullets = game.add.group();
    bullets.enableBody = true;

    gunSound = game.add.audio('gun');
    bounceSound = game.add.audio('bounce');

    var spawn1 = findSafeSpawnPosition(100, 100, 200);
    var spawn2 = findSafeSpawnPosition(arenaWidth - 100, arenaHeight - 100, 200);

    player1 = createTank(player1, spawn1.x, spawn1.y, 'tank1', true);
    player2 = createTank(player2, spawn2.x, spawn2.y, 'tank2', false);

    player1.bullets = 0;
    player2.bullets = 0;
    player1.score = 0;
    player2.score = 0;
    player1.controls = control1;
    player2.controls = control2;
    player1.health = maxHealth;
    player2.health = maxHealth;

    updateHealthDisplay();

    keyboard = game.input.keyboard;
    captureKeys(control1);
    captureKeys(control2);
    isGameOver = false;
    console.log('idle1 exists:', game.cache.checkImageKey('idle1'));
    console.log('idle2 exists:', game.cache.checkImageKey('idle2'));
    console.log('rundown1 exists:', game.cache.checkImageKey('rundown1'));

}

function restart() {
    document.getElementById('restartScreen').classList.remove('active');
    var score1 = player1.score;
    var score2 = player2.score;
    
    player1.destroy();
    player2.destroy();
    bullets.destroy(true, true);
    backgroundTiles.destroy(true, true);
    wallTilesKanan.destroy(true, true);
    wallTilesKiri.destroy(true, true);
    wallTilesBawah.destroy(true, true);
    wallTilesAtas.destroy(true, true);
    cornerInnerTiles.destroy(true, true);
    voidTiles.destroy(true, true);
    cornerKananBawahTiles.destroy(true, true);
    cornerKiriBawahTiles.destroy(true, true);
    cornKananTiles.destroy(true, true);
    cornKiriTiles.destroy(true, true);
    edgeAtasKiriTiles.destroy(true, true);
    edgeAtasKananTiles.destroy(true, true);

    generateOrganicMap();
    generateBackgroundTiles();
    
    bullets = game.add.group();
    bullets.enableBody = true;
    
    var spawn1 = findSafeSpawnPosition(100, 100, 200);
    var spawn2 = findSafeSpawnPosition(arenaWidth - 100, arenaHeight - 100, 200);
    
    player1 = createTank(player1, spawn1.x, spawn1.y, 'tank1', true);
    player2 = createTank(player2, spawn2.x, spawn2.y, 'tank2', false);
    
    player1.controls = control1;
    player2.controls = control2;
    player1.bullets = 0;
    player2.bullets = 0;
    player1.score = score1;
    player2.score = score2;
    player1.health = maxHealth;
    player2.health = maxHealth;
    player1.isDying = false;
    player2.isDying = false;    

    bullets.exists = true;
    isGameOver = false;
    updateHealthDisplay();
}

function newGame() {
    document.getElementById('gameOverScreen').classList.remove('active');
    
    player1.destroy();
    player2.destroy();
    bullets.destroy(true, true);
    backgroundTiles.destroy(true, true);
    wallTilesKanan.destroy(true, true);
    wallTilesKiri.destroy(true, true);
    wallTilesBawah.destroy(true, true);
    wallTilesAtas.destroy(true, true);
    cornerInnerTiles.destroy(true, true);
    voidTiles.destroy(true, true);
    cornerKananBawahTiles.destroy(true, true);
    cornerKiriBawahTiles.destroy(true, true);
    cornKananTiles.destroy(true, true);
    cornKiriTiles.destroy(true, true);
    edgeAtasKiriTiles.destroy(true, true);
    edgeAtasKananTiles.destroy(true, true);

    generateOrganicMap();
    generateBackgroundTiles();
    
    bullets = game.add.group();
    bullets.enableBody = true;
    
    var spawn1 = findSafeSpawnPosition(100, 100, 200);
    var spawn2 = findSafeSpawnPosition(arenaWidth - 100, arenaHeight - 100, 200);
    
    player1 = createTank(player1, spawn1.x, spawn1.y, 'tank1', true);
    player2 = createTank(player2, spawn2.x, spawn2.y, 'tank2', false);
    
    player1.controls = control1;
    player2.controls = control2;
    player1.bullets = 0;
    player2.bullets = 0;
    player1.score = 0;
    player2.score = 0;
    player1.health = maxHealth;
    player2.health = maxHealth;
    
    bullets.exists = true;
    isGameOver = false;
    
    document.getElementById('score1').innerHTML = 0;
    document.getElementById('score2').innerHTML = 0;
    updateHealthDisplay();
}

function updatePlayerCollisions(player) {
    game.physics.arcade.collide(player, wallTilesKanan);
    game.physics.arcade.collide(player, wallTilesKiri);
    game.physics.arcade.collide(player, wallTilesBawah);
    game.physics.arcade.collide(player, wallTilesAtas);
    game.physics.arcade.collide(player, cornerInnerTiles);
    game.physics.arcade.collide(player, cornerKananBawahTiles);
    game.physics.arcade.collide(player, cornerKiriBawahTiles);
    game.physics.arcade.collide(player, cornKananTiles);
    game.physics.arcade.collide(player, cornKiriTiles);
    game.physics.arcade.collide(player, edgeAtasKiriTiles);
    game.physics.arcade.collide(player, edgeAtasKananTiles);
    game.physics.arcade.collide(player, bullets, gameOver);
}

function manualControlPosition(player, controls, playerBullets) {
    var moving = false;
    var newDirection = player.currentDirection;
    
    // Deteksi input dari KEYBOARD
    var upPressed = keyboard.isDown(controls.up);
    var downPressed = keyboard.isDown(controls.down);
    var leftPressed = keyboard.isDown(controls.left);
    var rightPressed = keyboard.isDown(controls.right);
    var firePressed = keyboard.isDown(controls.fire);
    var fireJustPressed = keyboard.justPressed(controls.fire, bulletDelay);
    
    // ✅ Gabungkan input ESP32 untuk Player 1
    if(player === player1 && mqttConnected) {
        upPressed = upPressed || esp32Controls.up;
        downPressed = downPressed || esp32Controls.down;
        leftPressed = leftPressed || esp32Controls.left;
        rightPressed = rightPressed || esp32Controls.right;
        
        if(esp32Controls.fireJustPressed) {
            firePressed = true;
            fireJustPressed = true;
        }
    }
    
    // ✅ Gabungkan input ESP32 untuk Player 2
    if(player === player2 && mqttConnected2) {
        upPressed = upPressed || esp32Controls2.up;
        downPressed = downPressed || esp32Controls2.down;
        leftPressed = leftPressed || esp32Controls2.left;
        rightPressed = rightPressed || esp32Controls2.right;
        
        if(esp32Controls2.fireJustPressed) {
            firePressed = true;
            fireJustPressed = true;
            console.log('🔵 Player 2 firing! Bullets:', playerBullets, '/', maxBullets);
        }
    }
    
    // MOVEMENT dengan support DIAGONAL (8 arah)
    var velocityX = 0;
    var velocityY = 0;
    var isDiagonal = false;
    
    // Cek kombinasi tombol untuk diagonal
    if(upPressed && rightPressed) {
        velocityX = tankSpeed * 0.707;
        velocityY = -tankSpeed * 0.707;
        newDirection = 'right-up';
        moving = true;
        isDiagonal = true;
    } else if(upPressed && leftPressed) {
        velocityX = -tankSpeed * 0.707;
        velocityY = -tankSpeed * 0.707;
        newDirection = 'left-up';
        moving = true;
        isDiagonal = true;
    } else if(downPressed && rightPressed) {
        velocityX = tankSpeed * 0.707;
        velocityY = tankSpeed * 0.707;
        newDirection = 'right-down';
        moving = true;
        isDiagonal = true;
    } else if(downPressed && leftPressed) {
        velocityX = -tankSpeed * 0.707;
        velocityY = tankSpeed * 0.707;
        newDirection = 'left-down';
        moving = true;
        isDiagonal = true;
    } 
    else if(upPressed) {
        velocityY = -tankSpeed;
        newDirection = 'up';
        moving = true;
    } else if(downPressed) {
        velocityY = tankSpeed;
        newDirection = 'down';
        moving = true;
    } else if(leftPressed) {
        velocityX = -tankSpeed;
        newDirection = 'left';
        moving = true;
    } else if(rightPressed) {
        velocityX = tankSpeed;
        newDirection = 'right';
        moving = true;
    }
    
    player.body.velocity.x = velocityX;
    player.body.velocity.y = velocityY;
    
    if(newDirection !== player.currentDirection) {
        player.currentDirection = newDirection;
        player.animationFrame = 0;
        player.animationTimer = 0;
    }

    // FIRE
    if(firePressed && fireJustPressed && playerBullets < maxBullets) {
        var bulletAngle;
        
        switch(player.currentDirection) {
            case 'up':
                bulletAngle = -90;
                break;
            case 'down':
                bulletAngle = 90;
                break;
            case 'left':
                bulletAngle = 180;
                break;
            case 'right':
                bulletAngle = 0;
                break;
            case 'right-up':
                bulletAngle = -45;
                break;
            case 'left-up':
                bulletAngle = -135;
                break;
            case 'right-down':
                bulletAngle = 45;
                break;
            case 'left-down':
                bulletAngle = 135;
                break;
            default:
                bulletAngle = 90;
        }
        
        createBullet(player.position.x, player.position.y, bulletAngle, player.isPlayerOne);
    }
    
    // ✅ Reset fire untuk kedua player
    if(player === player1 && esp32Controls.fireJustPressed) {
        esp32Controls.fireJustPressed = false;
        esp32Controls.fire = false;
    }
    if(player === player2 && esp32Controls2.fireJustPressed) {
        esp32Controls2.fireJustPressed = false;
        esp32Controls2.fire = false;
    }
}


function update() {
    if(isGameOver) {
        return;
    }
    bullets.forEach(killBullets);
    game.physics.arcade.collide(bullets, wallTilesKanan, bulletCollided);
    game.physics.arcade.collide(bullets, wallTilesKiri, bulletCollided);
    game.physics.arcade.collide(bullets, wallTilesBawah, bulletCollided);
    game.physics.arcade.collide(bullets, wallTilesAtas, bulletCollided);
    game.physics.arcade.collide(bullets, cornerInnerTiles, bulletCollided);
    game.physics.arcade.collide(bullets, cornerKananBawahTiles, bulletCollided);
    game.physics.arcade.collide(bullets, cornerKiriBawahTiles, bulletCollided);
    game.physics.arcade.collide(bullets, cornKananTiles, bulletCollided);
    game.physics.arcade.collide(bullets, cornKiriTiles, bulletCollided);
    game.physics.arcade.collide(bullets, edgeAtasKiriTiles, bulletCollided);
    game.physics.arcade.collide(bullets, edgeAtasKananTiles, bulletCollided);
    updatePlayerCollisions(player1);
    updatePlayerCollisions(player2);
    updatePlayerPosition(player1);
    updatePlayerPosition(player2);
    
    // UPDATE ANIMASI
    if(!player1.isDying) updatePlayerAnimation(player1);
    if(!player2.isDying) updatePlayerAnimation(player2);
}

window.addEventListener('DOMContentLoaded', function() {
    document.getElementById('playButton').addEventListener('click', startGame);
    document.getElementById('restart').addEventListener('click', restart);
    document.getElementById('newGame').addEventListener('click', newGame);
    document.body.addEventListener('keypress', function(e) {
        if(e.which === 13) {
            if(document.getElementById('gameOverScreen').classList.contains('active')) {
                newGame();
            } else if(isGameOver) {
                restart();
            } else if(document.getElementById('landingPage').classList.contains('hidden') === false) {
                startGame();
            }
        }
    });
});