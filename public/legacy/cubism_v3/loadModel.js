// var getCursorPosition = nodeRequire('get-cursor-position');
var LIVE2DCUBISMCORE = Live2DCubismCore
//如果资源在CDN，一定要写http://或者https://否则会以本域名请求且为相对路径
//模型的model3.json文件路径
let GetModelPath = '';
let separator = '/';
let CleanModelPath = '';
var baseModelPath = '';
var rawModelPath = '';
var rawBaseModelPath = '';
var rawSeparator = '/';
var modelNames = [];
var modelPath;
var MotionEntries = [];
var activeInteractionTarget = null;
var activeMouseMoveHandler = null;
var activeMouseLeaveHandler = null;
var activeModelClickHandler = null;
var activeWindowBlurHandler = null;
var activeWindowFocusHandler = null;
var activeResizeHandler = null;
var activeModelLoadRequestId = 0;
var activeModelLoadRequest = null;
//Application全局变量
var app = null;
//模型渲染的位置
var tag_target = '#live2ds';
//待机的动作索引
var idleIndex;
//登录的动作索引，只针对动作文件中有idel字段的
var loginIndex;
//回港动作，只针对碧蓝航线等有回港动作，动作文件中有home字段
var homeIndex;
//触摸部位动作组
var TouchBody;var TouchHead;var TouchSpecial;
//模型偏移位置
var model_x = 0;
var model_y = 40; //40
var model_y_css_offset = 40;
//渲染模型的宽高
var modelWidth = 600;
var modelHight = 720;
//渲染模型的比例
var scale = 100;

function refreshModelPresentationState() {
    model_x = 0;
    model_y = 40;
    model_y_css_offset = 40;
    scale = 100;

    if (localStorage.getItem('localModelV3Yaxis') != null) {
        model_y = parseInt(localStorage.getItem('localModelV3Yaxis'));
        model_y_css_offset = model_y;
    }
    if (localStorage.getItem('localModelV3Xaxis') != null) {
        model_x = parseInt(localStorage.getItem('localModelV3Xaxis'));
    }
    if (localStorage.getItem('localModelV3Scale') != null) {
        scale = localStorage.getItem('localModelV3Scale');
    }

    scale = scale * 2; //抵消缩放高清晰度
    model_x = model_x * 2; //抵消缩放高清晰度
    console.log(scale);
}

function refreshModelPathState() {
    GetModelPath = localStorage.getItem('localModelPath') || '';
    rawModelPath = localStorage.getItem('localModelSourcePath') || '';
    separator = GetModelPath.includes('\\') ? '\\' : '/';
    rawSeparator = rawModelPath.includes('\\') ? '\\' : '/';

    var currentModelPath = rawModelPath || GetModelPath;
    var currentSeparator = currentModelPath.includes('\\') ? '\\' : '/';

    CleanModelPath = currentModelPath.slice((currentModelPath.lastIndexOf(currentSeparator)) + 1);
    baseModelPath = GetModelPath.slice(0, (GetModelPath.lastIndexOf(separator)));
    rawBaseModelPath = rawModelPath.slice(0, (rawModelPath.lastIndexOf(rawSeparator)));
    modelNames = [CleanModelPath.slice(0, -12).toString()];
    console.log("Live2dV3 PATH:" + baseModelPath);
    if (rawBaseModelPath) {
        console.log("Live2dV3 SOURCE PATH:" + rawBaseModelPath);
    }
}

function isResolvableUrl(path) {
    return /^(?:[a-z][a-z\d+.-]*:\/\/|data:|blob:)/i.test(path);
}

function convertLocalPathToAssetUrl(path) {
    if (!path || isResolvableUrl(path)) {
        return path;
    }

    if (window.__TAURI_INTERNALS__ && typeof window.__TAURI_INTERNALS__.convertFileSrc === 'function') {
        return window.__TAURI_INTERNALS__.convertFileSrc(path, 'asset');
    }

    return path;
}

function resolveCurrentModelUrl() {
    if (rawModelPath) {
        return convertLocalPathToAssetUrl(rawModelPath);
    }

    return GetModelPath;
}

function resolveModelResourcePath(relativePath) {
    if (!relativePath) {
        return '';
    }

    if (isResolvableUrl(relativePath)) {
        return relativePath;
    }

    if (rawBaseModelPath) {
        var nextRelativePath = relativePath.replace(/[\\/]/g, rawSeparator);
        return convertLocalPathToAssetUrl(rawBaseModelPath + rawSeparator + nextRelativePath);
    }

    return modelPath.substr(0, modelPath.lastIndexOf('/') + 1) + relativePath.replace(/\\/g, '/');
}

function loadErrorHandler(error, loader, resource) {
    var resourcePath = resource && resource.url ? resource.url : "unknown";
    console.error("Live2D resource load error:", resourcePath, error);
}

function destroyCurrentApp() {
    if (!app) {
        return;
    }

    try {
        if (app.ticker && typeof app.ticker.stop === 'function') {
            app.ticker.stop();
        }

        if (typeof app.stop === 'function') {
            app.stop();
        }

        if (typeof app.destroy === 'function') {
            app.destroy(false, {
                children: true,
                texture: false,
                baseTexture: false,
            });
        }
    } catch (error) {
        console.warn("Live2D app cleanup failed:", error);
    }

    app = null;
    window.__deskpetPixiApp = null;
}

function teardownInteractionBindings() {
    if (activeMouseMoveHandler && activeInteractionTarget) {
        activeInteractionTarget.removeEventListener("mousemove", activeMouseMoveHandler);
        activeMouseMoveHandler = null;
    }

    if (activeMouseLeaveHandler && activeInteractionTarget) {
        activeInteractionTarget.removeEventListener("mouseleave", activeMouseLeaveHandler);
        activeMouseLeaveHandler = null;
    }

    if (activeModelClickHandler && activeInteractionTarget) {
        activeInteractionTarget.removeEventListener("click", activeModelClickHandler);
        activeModelClickHandler = null;
    }

    activeInteractionTarget = null;

    if (activeWindowBlurHandler) {
        window.removeEventListener("blur", activeWindowBlurHandler);
        activeWindowBlurHandler = null;
    }

    if (activeWindowFocusHandler) {
        window.removeEventListener("focus", activeWindowFocusHandler);
        activeWindowFocusHandler = null;
    }

    if (activeResizeHandler) {
        window.removeEventListener("resize", activeResizeHandler);
        activeResizeHandler = null;
    }
}

function cleanupModelV3Runtime() {
    teardownInteractionBindings();
    destroyCurrentApp();

    if (AudioPlayer) {
        try {
            AudioPlayer.pause();
            AudioPlayer.currentTime = 0;
        } catch (error) {
            console.warn("Live2D audio cleanup failed:", error);
        }
    }

    if (activeModelLoadRequest && !activeModelLoadRequest.settled) {
        activeModelLoadRequest.settled = true;
        activeModelLoadRequest.reject(new Error("模型加载已中断。"));
        activeModelLoadRequest = null;
    }

    MotionEntries = [];
    idleIndex = null;
    loginIndex = null;
    homeIndex = null;
    TouchBody = null;
    TouchHead = null;
    TouchSpecial = null;
}

window.__deskpetCleanupModelV3 = cleanupModelV3Runtime;

function applyV3CanvasLayout() {
    var live2dCanvas = document.getElementById("live2d");
    var live2dContainer = document.getElementById("live2ds");

    if (!live2dCanvas || !live2dContainer) {
        return;
    }

    live2dCanvas.style.width = modelWidth + "px";
    live2dCanvas.style.height = modelHight + "px";
    live2dCanvas.style.transform = "scale(0.5)";
    live2dContainer.style.display = "flex";
    live2dContainer.style.justifyContent = "center";
    live2dContainer.style.alignItems = "center";
    live2dContainer.style.transform = "translateY(" + model_y_css_offset + "px)";
}

if ((localStorage.getItem('localModelPath') || '').slice(-11) == 'model3.json') {
    refreshModelPathState();
    refreshModelPresentationState();
    applyV3CanvasLayout();
}
//测试用，加载时间起点，不保证准确性
var startTime = null;
//音频播放器，用于播放音频
var AudioPlayer = new Audio();
//存储模型动作原始json
function beginModelLoadRequest() {
    if (activeModelLoadRequest && typeof activeModelLoadRequest.reject === "function") {
        activeModelLoadRequest.reject(new Error("已取消之前的模型加载请求。"));
    }

    activeModelLoadRequestId += 1;

    var request = {
        id: activeModelLoadRequestId,
        promise: null,
        reject: null,
        resolve: null,
        settled: false,
    };

    request.promise = new Promise(function (resolve, reject) {
        request.resolve = resolve;
        request.reject = reject;
    });

    activeModelLoadRequest = request;
    return request;
}

function settleModelLoadRequest(requestId, error) {
    if (!activeModelLoadRequest || activeModelLoadRequest.id !== requestId || activeModelLoadRequest.settled) {
        return;
    }

    activeModelLoadRequest.settled = true;

    if (error) {
        activeModelLoadRequest.reject(error);
    } else {
        activeModelLoadRequest.resolve();
    }

    activeModelLoadRequest = null;
}

function getMotionDefinition(index) {
    if (index == null || index < 0 || index >= MotionEntries.length) {
        return null;
    }

    return MotionEntries[index].definition || null;
}

function getPlayableMotionIndices(motions) {
    var indices = [];

    for (var i = 0; i < motions.length; i++) {
        if (motions[i]) {
            indices.push(i);
        }
    }

    return indices;
}

function getRandomMotionIndex(motions) {
    var playableMotionIndices = getPlayableMotionIndices(motions);

    if (playableMotionIndices.length === 0) {
        return null;
    }

    return playableMotionIndices[Math.floor(Math.random() * playableMotionIndices.length)];
}

function playMotionSoundByIndex(index) {
    var motionDefinition = getMotionDefinition(index);

    if (motionDefinition && motionDefinition.Sound) {
        AudioPlayer.src = resolveModelResourcePath(motionDefinition.Sound);
        AudioPlayer.play();
    }
}

function playMotionByIndex(model, motions, index) {
    if (index == null || !motions[index]) {
        return false;
    }

    model.animator.getLayer("motion").play(motions[index]);
    playMotionSoundByIndex(index);
    return true;
}
//第一种方式初始化模型，通过model3.json的内容去导入
function initModelConfig(modelJson, requestId){
    PIXI.loader.reset();
    PIXI.utils.destroyTextureCache();
    idleIndex = null;
    loginIndex = null;
    homeIndex = null;
    TouchBody = null;
    TouchHead = null;
    TouchSpecial = null;
    MotionEntries = [];

    var fileReferences = modelJson.FileReferences;
    var mocPath =  fileReferences.Moc;
    loadMoc(mocPath);
    var textures = fileReferences.Textures;
    loadTextures(textures);
    var phyPath = fileReferences.Physics;
    loadPhyPath(phyPath);
    for (var key in fileReferences.Motions) {
        loadMotions(fileReferences.Motions[key]);
    }
    PIXI.loader
        .on("start", loadStartHandler)
        .on("progress", loadProgressHandler)
        .on("error", function (error, loader, resource) {
            loadErrorHandler(error, loader, resource);
            var resourcePath = resource && resource.url ? resource.url : "unknown";
            settleModelLoadRequest(requestId, new Error("Live2D 资源加载失败：" + resourcePath));
        })
        .on("complete", loadCompleteHandler)
        .load(function (loader, resources) {
        try {
            var canvas = document.querySelector(tag_target);
            var view = canvas.querySelector('canvas');
            teardownInteractionBindings();
            destroyCurrentApp();
            app = new PIXI.Application(modelWidth, modelHight, {
                transparent: true,
                preserveDrawingBuffer: true,
                view: view
            });
            window.__deskpetPixiApp = app;

            if (!resources['moc'] || !resources['moc'].data) {
                throw new Error("模型 moc3 文件加载失败。");
            }

            var moc = Live2DCubismCore.Moc.fromArrayBuffer(resources['moc'].data);
            var builder = new LIVE2DCUBISMPIXI.ModelBuilder();
            builder.setMoc(moc);
            builder.setTimeScale(1);
            var textureIndex = 0;
            for (var key in resources) {
                if(key.indexOf('texture')!= -1){
                    builder.addTexture(textureIndex++ , resources[key].texture);
                }
            }
            if(resources['physics']){ builder.setPhysics3Json(resources['physics'].data); }
            var model = builder.build();

            if (!model) {
                throw new Error("Live2D 模型构建失败。");
            }

            app.stage.addChild(model);
            app.stage.addChild(model.masks);
            var motions = setMotions(model,resources);
            setMouseTrick(model,app,canvas,motions);
            setOnResize(model,app);
            settleModelLoadRequest(requestId);
        } catch (error) {
            settleModelLoadRequest(
                requestId,
                error instanceof Error ? error : new Error(String(error)),
            );
            throw error;
        }
    });
}
//加载MOC文件
function loadMoc(mocPath){
    if(typeof(mocPath) !== 'undefined'){
        PIXI.loader.add('moc', resolveModelResourcePath(mocPath), { xhrType: PIXI.loaders.Resource.XHR_RESPONSE_TYPE.BUFFER });
    }else{
        console.log('Not find moc');
    }
}
//加载 texture 文件
function loadTextures(textures){
    if(textures.length >0){
        for (var i = 0; i < textures.length; i++) {
            //loadTextures;
            PIXI.loader.add('texture' + ( i + 1) , resolveModelResourcePath(textures[i]));
        }
    }else{
        console.log("Not find textures");
    }
}
// 加载physics文件
function loadPhyPath(phyPath){
    if(typeof(phyPath) !== 'undefined'){
        PIXI.loader.add('physics', resolveModelResourcePath(phyPath), { xhrType: PIXI.loaders.Resource.XHR_RESPONSE_TYPE.JSON });
    }else{
        console.log('Not find physics');
    }
}
//加载动作文件
function legacyLoadMotions(motions){
    //动作总数
    if(motions.length >0){
        for (var i = 0; i < motions.length; i++) {
            var motionIndex = MotionEntries.length;
            var motionFile = String(motions[i].File || '');
            var motionFileLower = motionFile.toLowerCase();
            var resourceKey = 'motion' + motionIndex;

            PIXI.loader.add(resourceKey, resolveModelResourcePath(motionFile), { xhrType: PIXI.loaders.Resource.XHR_RESPONSE_TYPE.JSON });
            if(motionFileLower.indexOf('idle')!= -1 || motionFileLower.indexOf('bound')!= -1){
                idleIndex = motionIndex;
            }else if(motionFileLower.indexOf('login') != -1){
                loginIndex = motionIndex;
            }else if(motionFileLower.indexOf('home') != -1){
                homeIndex = motionIndex;
            }else if(motionFileLower.indexOf('body') != -1){
                TouchBody = motionIndex;
            }else if(motionFileLower.indexOf('head') != -1){
                TouchHead = motionIndex;
            }else if(motionFileLower.indexOf('special') != -1){
                TouchSpecial = motionIndex;
            }

            MotionEntries.push({
                definition: motions[i],
                resourceKey: resourceKey,
            });
        }
        MotionsJSON = motions; //将原始json数据存储
    }else{
        console.error('Not find motions');
    }
}
//另一种初始化模型方式
function initModels(data){
    var model3Obj = {data:data,url: modelPath.substr(0, modelPath.lastIndexOf('/') + 1)};
    //清除loader内的内容，并清除缓存中的内容
    PIXI.loader.reset();
    PIXI.utils.destroyTextureCache();
    MotionEntries = [];
    for (var key in data.FileReferences.Motions) {
        loadMotions(data.FileReferences.Motions[key]);
    }
    //调用此方法直接加载，并传入设置模型的回调方法
    new LIVE2DCUBISMPIXI.ModelBuilder().buildFromModel3Json(
      PIXI.loader
        .on("start", loadStartHandler)
        .on("progress", loadProgressHandler)
        .on("error", loadErrorHandler)
        .on("complete", loadCompleteHandler),
      model3Obj,
      setModel
    );  
}
//设置模型的回调方法
function setModel(model){
    var canvas = document.querySelector(tag_target);
    var view = canvas.querySelector('canvas');
    //重复加载模型是，先停止渲染，否则后台WebGL会报警告
    teardownInteractionBindings();
    destroyCurrentApp();
    app = new PIXI.Application(modelWidth, modelHight, {
        transparent: true,
        preserveDrawingBuffer: true,
        view: view
    });
    window.__deskpetPixiApp = app;
    app.stage.addChild(model);
    app.stage.addChild(model.masks);
    var motions = setMotions(model,PIXI.loader.resources);
    setMouseTrick(model,app,canvas,motions);
    setOnResize(model,app);
}
//设置模型动作
function legacySetMotions(model,resources){
    //动作数组，存放格式化好的动作数据
    var motions = [];
    for (var i = 0; i < MotionEntries.length; i++) {
        var resource = resources[MotionEntries[i].resourceKey];

        if (resource && resource.data) {
            motions.push(LIVE2DCUBISMFRAMEWORK.Animation.fromMotion3Json(resource.data));
        } else {
            console.warn("Motion resource missing:", MotionEntries[i].resourceKey, MotionEntries[i].definition);
            motions.push(null);
        }
    }
    var timeOut;
    if(motions.length > 0){
        window.clearTimeout(timeOut);
        model.animator.addLayer("motion", LIVE2DCUBISMFRAMEWORK.BuiltinAnimationBlenders.OVERRIDE, 1.0);
        if(null != loginIndex && null != idleIndex){//如果有登录和待机动作，则在登录动作完成后切换到待机动作
            model.animator.getLayer("motion").play(motions[loginIndex]);

            if(MotionsJSON[loginIndex].Sound) {AudioPlayer.src=resolveModelResourcePath(MotionsJSON[loginIndex].Sound);AudioPlayer.play();}
            
            timeOut = setTimeout( function(){model.animator.getLayer("motion").play(motions[idleIndex]);}, motions[loginIndex].duration * 1000 );
        }else if(null == loginIndex && null != idleIndex) {
            //如果没有登录动作，则默认随机播放动作
            let Rander = Math.floor(Math.random() * motions.length)
            model.animator.getLayer("motion").play(motions[Rander]);

            if (MotionsJSON[Rander].Sound){AudioPlayer.src=resolveModelResourcePath(MotionsJSON[Rander].Sound);AudioPlayer.play();}
            
            timeOut = setTimeout( function(){model.animator.getLayer("motion").play(motions[idleIndex]);}, motions[Rander].duration * 1000 );
        }
        else {
            //如果没有登录与待机动作，则默认播放第一个动作
            model.animator.getLayer("motion").play(motions[0]);
            if (MotionsJSON[0].Sound) {AudioPlayer = new Audio(resolveModelResourcePath(MotionsJSON[0].Sound));AudioPlayer.play();}
        }
    }
    return motions;
}
//设置鼠标追击
//计算坐标时将modelWidth/Height除以4,消除2x缩放高清晰度的影响
function legacySetMouseTrick(model,app,canvas,motions){
    var relative_x = 0, relative_y = 0; //记录鼠标相对坐标
    var interactionTarget = canvas.querySelector('canvas') || canvas;
    var rect = interactionTarget.getBoundingClientRect();
    var center_x = modelWidth/4 + rect.left, center_y = modelHight/4 + rect.top;
    var mouse_x = center_x, mouse_y = center_y;
    var angle_x = model.parameters.ids.indexOf("ParamAngleX");
    if(angle_x < 0){ angle_x = model.parameters.ids.indexOf("PARAM_ANGLE_X"); }
    var angle_y = model.parameters.ids.indexOf("ParamAngleY");
    if(angle_y < 0){ angle_y = model.parameters.ids.indexOf("PARAM_ANGLE_Y"); }
    var eye_x = model.parameters.ids.indexOf("ParamEyeBallX");
    if(eye_x < 0){ eye_x = model.parameters.ids.indexOf("PARAM_EYE_BALL_X"); }
    var eye_y = model.parameters.ids.indexOf("ParamEyeBallY");
    if(eye_y < 0){ eye_y = model.parameters.ids.indexOf("PARAM_EYE_BALL_Y"); }
    app.ticker.add(function (deltaTime) {
        rect = interactionTarget.getBoundingClientRect();
        center_x = modelWidth/4 + rect.left, center_y = modelHight/4 + rect.top;
        var x = mouse_x - center_x;
        var y = mouse_y - center_y;
        relative_x = x, relative_y = y; //记录相对坐标
        model.parameters.values[angle_x] = x * 0.1;
        model.parameters.values[angle_y] = -y * 0.1;
        model.parameters.values[eye_x] = x * 0.005;
        model.parameters.values[eye_y] = -y * 0.005;
        model.update(deltaTime);
        model.masks.update(app.renderer);
    });
    var mouseMove;
    activeInteractionTarget = interactionTarget;
    activeMouseMoveHandler = function(e){
        window.clearTimeout(mouseMove);
        mouse_x = e.clientX;
        mouse_y = e.clientY;
        if(localStorage.getItem('enableAutoalign') == 'false'){;}
        else{mouseMove =  window.setTimeout(function(){mouse_x = center_x , mouse_y = center_y} , 5000);}
    };
    activeInteractionTarget.addEventListener("mousemove", activeMouseMoveHandler);
    activeMouseLeaveHandler = function(){
        window.clearTimeout(mouseMove);
        mouse_x = center_x;
        mouse_y = center_y;
    };
    activeInteractionTarget.addEventListener("mouseleave", activeMouseLeaveHandler);
    var timeOut;
    activeModelClickHandler = function(e){
        window.clearTimeout(timeOut);
        if(motions.length == 0){ return; }
        mouse_x = e.clientX;
        mouse_y = e.clientY;
        relative_x = mouse_x - center_x;
        relative_y = mouse_y - center_y;
            var rand = Math.floor(Math.random() * motions.length);
            model.animator.getLayer("motion").stop();
            if(TouchSpecial && rand==TouchSpecial && TouchBody){rand=TouchBody;} else if (TouchSpecial && rand==TouchSpecial && !TouchBody) {rand=0;}
            if(TouchHead && rand==TouchHead && TouchBody){rand=TouchBody;} else if (TouchHead && rand==TouchHead && !TouchBody) {rand=0;}
            if(relative_y < -65 && TouchHead){rand = TouchHead;}
            // else if(relative_y > 30 && relative_y < 70 && relative_x > -50 && relative_x < 50 && TouchBody){rand = TouchBody;}
            else if(relative_y < 30 && relative_y >-30 && relative_x > -45 && relative_x < 45 && TouchSpecial){rand = TouchSpecial;}

            model.animator.getLayer("motion").play(motions[rand]);
            if (MotionsJSON[rand].Sound) {
            AudioPlayer.src=resolveModelResourcePath(MotionsJSON[rand].Sound);AudioPlayer.play();}
            //如果有登录动作，则在随机播放动作结束后回到待机动作
            if(null != idleIndex){
                timeOut = setTimeout( function(){model.animator.getLayer("motion").play(motions[idleIndex]);}, motions[rand].duration * 1000 );
            }
    };
    activeInteractionTarget.addEventListener("click", activeModelClickHandler);
    var onfocusTime;
    sessionStorage.setItem('Onblur', '0');
    activeWindowBlurHandler = function(){
        if('0' == sessionStorage.getItem('Onblur')){
            onfocusTime = setTimeout(function(){sessionStorage.setItem('Onblur','1');},30000);
        }
    };
    window.addEventListener("blur", activeWindowBlurHandler);
    activeWindowFocusHandler = function(){
        window.clearTimeout(onfocusTime);
        if(motions.length > 0){
            if('1' == sessionStorage.getItem('Onblur')){
                model.animator.getLayer("motion").stop();
                if(null != loginIndex && null != idleIndex){//如果有回港和待机动作，则在登录动作完成后切换到待机动作
                    model.animator.getLayer("motion").play(motions[homeIndex]);
                    onfocusTime = setTimeout( function(){model.animator.getLayer("motion").play(motions[idleIndex]);sessionStorage.setItem('Onblur', '0');}, motions[homeIndex].duration * 1000 );
                }else{
                    //如果没有，则默认播放第一个动作
                    model.animator.getLayer("motion").play(motions[0]);
                }
            }
        }
    };
    window.addEventListener("focus", activeWindowFocusHandler);
}
//设置浏览器onResize事件
function setOnResize(model, app){
    activeResizeHandler = function (event) {
        if (event === void 0) { event = null; }
            var width = modelWidth;
            var height = modelHight;
            app.view.style.width = width + "px";
            app.view.style.height = height + "px";
            app.renderer.resize(width, height);
            model.position = new PIXI.Point(modelWidth/2 + model_x, modelHight/2);
            model.scale = new PIXI.Point(scale,scale);
            model.masks.resize(app.view.width, app.view.height);
    };
    activeResizeHandler();
    window.addEventListener("resize", activeResizeHandler);
}
//获取页面内容方法
function bodyOrHtml(){
    if('scrollingElement' in document){ return document.scrollingElement; }
    if(navigator.userAgent.indexOf('WebKit') != -1){ return document.body; }
    return document.documentElement;
}
//加载模型开始时Handler
function loadStartHandler(){
    //优化加载开始计时
    startTime = new Date();
    console.log("Start loading Model at " + startTime);
}
//加载模型Handler，监控加载进度
function loadProgressHandler(loader) {
    console.log("progress: " + Math.round(loader.progress) + "%");
}
//加载模型结束Handler
function loadCompleteHandler(){
    var loadTime = new Date().getTime() - startTime.getTime();
    console.log('Model initialized in '+ loadTime/1000 + ' second');
    PIXI.loader.off("start", loadStartHandler);//监听事件在加载完毕后取消
    PIXI.loader.off("progress", loadProgressHandler);//监听事件在加载完毕后取消
    PIXI.loader.off("complete", loadCompleteHandler);//监听事件在加载完毕后取消
}
//简单发送AJAX异步请求读取json文件
function legacyLoadModelV3(){
    refreshModelPathState();
    refreshModelPresentationState();
    applyV3CanvasLayout();
    //随机模型，如果想指定模型可以将随机值改为指定参数，或直接传指定模型名
    var modelName =  modelNames[Math.floor(Math.random() * modelNames.length )];
    //拼接路径
    //如果model3的文件形如baseModelPath/xxx/xxx.model3.json则下面不用修改，否则按照文件路径进行修改
    modelPath =  resolveCurrentModelUrl() || (baseModelPath + "/" + modelName + ".model3.json");//baseModelPath + modelName + "/" + modelName + ".model3.json";
    var ajax = null;
    if(window.XMLHttpRequest){ajax = new XMLHttpRequest();}else if(window.ActiveObject){
        ajax = new ActiveXObject("Microsoft.XMLHTTP");
    }else{
        throw new Error('loadModelJsonError');
    }  
    ajax.open('GET', modelPath, true);
    ajax.send();
    ajax.onreadystatechange = function(){
        if(ajax.readyState == 4){  
            if(ajax.status == 200 || (ajax.status == 0 && ajax.responseText)){ 
                var data = JSON.parse(ajax.responseText)
                initModelConfig(data);
            }else{
                console.error('Response error,Code:' + ajax.status + ',Path:' + modelPath);
            }
        }
    };
}

function loadMotions(motions){
    if(motions.length > 0){
        for (var i = 0; i < motions.length; i++) {
            var motionIndex = MotionEntries.length;
            var motionFile = String(motions[i].File || '');
            var motionFileLower = motionFile.toLowerCase();
            var resourceKey = 'motion' + motionIndex;

            PIXI.loader.add(resourceKey, resolveModelResourcePath(motionFile), {
                xhrType: PIXI.loaders.Resource.XHR_RESPONSE_TYPE.JSON,
            });

            if(motionFileLower.indexOf('idle') != -1 || motionFileLower.indexOf('bound') != -1){
                idleIndex = motionIndex;
            }else if(motionFileLower.indexOf('login') != -1){
                loginIndex = motionIndex;
            }else if(motionFileLower.indexOf('home') != -1){
                homeIndex = motionIndex;
            }else if(motionFileLower.indexOf('body') != -1){
                TouchBody = motionIndex;
            }else if(motionFileLower.indexOf('head') != -1){
                TouchHead = motionIndex;
            }else if(motionFileLower.indexOf('special') != -1){
                TouchSpecial = motionIndex;
            }

            MotionEntries.push({
                definition: motions[i],
                resourceKey: resourceKey,
            });
        }
    }else{
        console.error('Not find motions');
    }
}

function setMotions(model,resources){
    var motions = [];

    for (var i = 0; i < MotionEntries.length; i++) {
        var motionEntry = MotionEntries[i];
        var resource = resources[motionEntry.resourceKey];

        if (resource && resource.data) {
            motions.push(LIVE2DCUBISMFRAMEWORK.Animation.fromMotion3Json(resource.data));
        } else {
            console.warn("Motion resource missing:", motionEntry.resourceKey, motionEntry.definition);
            motions.push(null);
        }
    }

    var timeOut;

    if(motions.length > 0){
        window.clearTimeout(timeOut);
        model.animator.addLayer("motion", LIVE2DCUBISMFRAMEWORK.BuiltinAnimationBlenders.OVERRIDE, 1.0);

        if(null != loginIndex && null != idleIndex && motions[loginIndex] && motions[idleIndex]){
            playMotionByIndex(model, motions, loginIndex);
            timeOut = setTimeout(function(){
                playMotionByIndex(model, motions, idleIndex);
            }, motions[loginIndex].duration * 1000 );
        }else if(null == loginIndex && null != idleIndex && motions[idleIndex]) {
            var randomMotionIndex = getRandomMotionIndex(motions);

            if (randomMotionIndex != null && playMotionByIndex(model, motions, randomMotionIndex)) {
                timeOut = setTimeout(function(){
                    playMotionByIndex(model, motions, idleIndex);
                }, motions[randomMotionIndex].duration * 1000 );
            } else {
                playMotionByIndex(model, motions, idleIndex);
            }
        }else{
            var firstMotionIndex = getRandomMotionIndex(motions);

            if (firstMotionIndex != null) {
                playMotionByIndex(model, motions, firstMotionIndex);
            }
        }
    }

    return motions;
}

function setMouseTrick(model,app,canvas,motions){
    var relative_x = 0, relative_y = 0;
    var interactionTarget = canvas.querySelector('canvas') || canvas;
    var rect = interactionTarget.getBoundingClientRect();
    var center_x = modelWidth/4 + rect.left, center_y = modelHight/4 + rect.top;
    var mouse_x = center_x, mouse_y = center_y;
    var angle_x = model.parameters.ids.indexOf("ParamAngleX");
    if(angle_x < 0){ angle_x = model.parameters.ids.indexOf("PARAM_ANGLE_X"); }
    var angle_y = model.parameters.ids.indexOf("ParamAngleY");
    if(angle_y < 0){ angle_y = model.parameters.ids.indexOf("PARAM_ANGLE_Y"); }
    var eye_x = model.parameters.ids.indexOf("ParamEyeBallX");
    if(eye_x < 0){ eye_x = model.parameters.ids.indexOf("PARAM_EYE_BALL_X"); }
    var eye_y = model.parameters.ids.indexOf("ParamEyeBallY");
    if(eye_y < 0){ eye_y = model.parameters.ids.indexOf("PARAM_EYE_BALL_Y"); }

    app.ticker.add(function (deltaTime) {
        rect = interactionTarget.getBoundingClientRect();
        center_x = modelWidth/4 + rect.left, center_y = modelHight/4 + rect.top;
        var x = mouse_x - center_x;
        var y = mouse_y - center_y;
        relative_x = x, relative_y = y;
        model.parameters.values[angle_x] = x * 0.1;
        model.parameters.values[angle_y] = -y * 0.1;
        model.parameters.values[eye_x] = x * 0.005;
        model.parameters.values[eye_y] = -y * 0.005;
        model.update(deltaTime);
        model.masks.update(app.renderer);
    });

    var mouseMove;
    activeInteractionTarget = interactionTarget;
    activeMouseMoveHandler = function(e){
        window.clearTimeout(mouseMove);
        mouse_x = e.clientX;
        mouse_y = e.clientY;
        if(localStorage.getItem('enableAutoalign') == 'false'){;}
        else{mouseMove =  window.setTimeout(function(){mouse_x = center_x , mouse_y = center_y} , 5000);}
    };
    activeInteractionTarget.addEventListener("mousemove", activeMouseMoveHandler);

    activeMouseLeaveHandler = function(){
        window.clearTimeout(mouseMove);
        mouse_x = center_x;
        mouse_y = center_y;
    };
    activeInteractionTarget.addEventListener("mouseleave", activeMouseLeaveHandler);

    var timeOut;
    activeModelClickHandler = function(e){
        window.clearTimeout(timeOut);
        if(motions.length == 0){ return; }
        mouse_x = e.clientX;
        mouse_y = e.clientY;
        relative_x = mouse_x - center_x;
        relative_y = mouse_y - center_y;

        var rand = getRandomMotionIndex(motions);
        if (rand == null) { return; }

        model.animator.getLayer("motion").stop();

        if(TouchSpecial != null && rand == TouchSpecial && TouchBody != null){rand=TouchBody;}
        else if (TouchSpecial != null && rand == TouchSpecial && TouchBody == null) {rand=0;}

        if(TouchHead != null && rand == TouchHead && TouchBody != null){rand=TouchBody;}
        else if (TouchHead != null && rand == TouchHead && TouchBody == null) {rand=0;}

        if(relative_y < -65 && TouchHead != null){rand = TouchHead;}
        else if(relative_y < 30 && relative_y >-30 && relative_x > -45 && relative_x < 45 && TouchSpecial != null){rand = TouchSpecial;}

        if (!playMotionByIndex(model, motions, rand)) {
            return;
        }

        if(null != idleIndex && motions[idleIndex]){
            timeOut = setTimeout(function(){
                playMotionByIndex(model, motions, idleIndex);
            }, motions[rand].duration * 1000 );
        }
    };
    activeInteractionTarget.addEventListener("click", activeModelClickHandler);

    var onfocusTime;
    sessionStorage.setItem('Onblur', '0');
    activeWindowBlurHandler = function(){
        if('0' == sessionStorage.getItem('Onblur')){
            onfocusTime = setTimeout(function(){sessionStorage.setItem('Onblur','1');},30000);
        }
    };
    window.addEventListener("blur", activeWindowBlurHandler);

    activeWindowFocusHandler = function(){
        window.clearTimeout(onfocusTime);
        if(motions.length > 0){
            if('1' == sessionStorage.getItem('Onblur')){
                model.animator.getLayer("motion").stop();
                if(null != homeIndex && null != idleIndex && motions[homeIndex] && motions[idleIndex]){
                    playMotionByIndex(model, motions, homeIndex);
                    onfocusTime = setTimeout(function(){
                        playMotionByIndex(model, motions, idleIndex);
                        sessionStorage.setItem('Onblur', '0');
                    }, motions[homeIndex].duration * 1000 );
                }else{
                    var fallbackMotionIndex = getRandomMotionIndex(motions);
                    if (fallbackMotionIndex != null) {
                        playMotionByIndex(model, motions, fallbackMotionIndex);
                    }
                }
            }
        }
    };
    window.addEventListener("focus", activeWindowFocusHandler);
}

function loadModelV3(){
    var request = beginModelLoadRequest();

    refreshModelPathState();
    refreshModelPresentationState();
    applyV3CanvasLayout();

    var modelName = modelNames[Math.floor(Math.random() * modelNames.length )];
    modelPath = resolveCurrentModelUrl() || (baseModelPath + "/" + modelName + ".model3.json");

    var ajax = null;
    if(window.XMLHttpRequest){ajax = new XMLHttpRequest();}else if(window.ActiveObject){
        ajax = new ActiveXObject("Microsoft.XMLHTTP");
    }else{
        var initError = new Error('loadModelJsonError');
        settleModelLoadRequest(request.id, initError);
        throw initError;
    }

    ajax.open('GET', modelPath, true);
    ajax.onerror = function(){
        settleModelLoadRequest(request.id, new Error('Response error,Path:' + modelPath));
    };
    ajax.send();
    ajax.onreadystatechange = function(){
        if(ajax.readyState == 4){
            if(ajax.status == 200 || (ajax.status == 0 && ajax.responseText)){
                try {
                    var data = JSON.parse(ajax.responseText);
                    initModelConfig(data, request.id);
                } catch (error) {
                    settleModelLoadRequest(
                        request.id,
                        error instanceof Error ? error : new Error(String(error)),
                    );
                }
            }else{
                console.error('Response error,Code:' + ajax.status + ',Path:' + modelPath);
                settleModelLoadRequest(
                    request.id,
                    new Error('Response error,Code:' + ajax.status + ',Path:' + modelPath),
                );
            }
        }
    };

    return request.promise;
}
