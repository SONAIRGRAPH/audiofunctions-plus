import React, { useEffect, useRef, useState } from "react";
import JXG from "jsxgraph";
import { useGraphContext } from "../../context/GraphContext";
import { create, all, forEach } from 'mathjs'
import { checkMathSpell, transformAssingnments, transformMathConstants, functionDefPiecewiseToString } from "../../utils/parse";
import { getActiveFunctions, getLandmarksN, getFunctionInstrumentN } from "../../utils/graphObjectOperations";
import { clampX, boundaryWindows } from "../../utils/boundaryGeometry";
import { piecewiseBreaks, sampleCurve } from "../../utils/curveSampling";
import { ensureToneStarted } from "../../utils/toneAudio";
import { useAnnouncement } from '../../context/AnnouncementContext';
import { useInstruments } from "../../context/InstrumentsContext";
import { InstrumentFrequencyType } from "../../config/instruments";
import { cancelBoundsAnnouncement } from "../../utils/boundsAnnouncement";
import { getLineWidthScale } from "../../utils/prefs";

const config = { }
const math = create(all, config)

// Number of x axis divisions (can be made configurable)
const X_AXIS_DIVISIONS = 10;

// Axis stroke width before the line width preference. Mirrors
// --af-stroke-axis-base in styles/theme.css; keep both in sync.
const AXIS_STROKE_BASE_PX = 1.4;

// Axis numbers: rem instead of JSXGraph's 12px, so they follow the text size
// preference without rebuilding the board (0.75rem = 12px at the default
// size). The empty default style drops JSXGraph's inline Arial, so the font
// preference from graph.css applies. Placement keeps JSXGraph's defaults.
const AXIS_LABEL_STYLE = Object.freeze({
  fontSize: 1.1,
  fontUnit: "rem",
  cssDefaultStyle: "",
});

// txtraw is a string of the form [[expr_1,ineq_1],[expr_2,ineq_2],..,[expr_n,ineq_n]]
// where expr_i is an expression in the variable x that defines a function in the interval defined by ineq_i
// for instance [[x+5,x < -4],[x^2,-4<=x < 1],[x-2,1<=x < 3],[5,x==3],[x-2,3 < x < 5],[3,5<= x]]
// it should be previously checked that it is a valid piecewise function or a math expression
// pointSize is already scaled by the line width preference, see useLineWidthScale
function createEndPoints(func,board,pointSize){
    // we are allowing the use of the power operator **, so we replace it by ^ to be able to parse it
    // we are also transforming the math constants to be able to parse them
    // WARNING nthroot is not implemented in mathjs, we need nthRoot, so when using mathjs, we need to change nthroot to nthRoot
    // WARNING ln is not implemented in mathjs, we need log, so when using mathjs, we need to change ln to log
    // console.log("Creating endpoints for function: ", func);
    if (func.type === "function"){
      return [[],[]];
    }
    if (func.type != "piecewise_function"){
      console.error("createEndPoints: function type not recognized");
      return [];
    }
    const txtraw = functionDefPiecewiseToString(func.functionDef);
    // console.log("Raw piecewise function string:", txtraw);
    const txt2mathjs = txtraw.replaceAll("**","^").replaceAll("nthroot","nthRoot").replaceAll("ln","log");
    // console.log("Transformed piecewise function string for mathjs:", txt2mathjs);
    const parsed = transformMathConstants(math.parse(txt2mathjs));
    // console.log("Parsed piecewise function:", parsed.toString());
    const types_to_be_deleted= ["isolated", "unequal"]; // we remove these types of points of interest, since they will be redefined
    const filteredPoints = func.pointOfInterests.filter(
      point => !types_to_be_deleted.includes(point.type)
    );
    func.pointOfInterests = filteredPoints;
    // console.log(func);

    if (!("items" in parsed)){ // not a piecewise function
        return [[],[]];
    }
    const l = parsed.items; //list of items, each item is a pair [expr,ineq]
    let ineq,v,a,b,p,i,fn,fv;
    const endpoints = []; // the endpoints of the intervals
    for (i=0;i< l.length;i++){
        ineq = transformAssingnments(l[i].items[1]); // the inequality or equality of ith item, we change assignments to equalities
        fn = l[i].items[0]; // the expression of the function in the ith item
        if (fn.type == "AssignmentNode"){ // if it is an assignment, we get the expression of the assignment
          fn=fn.value;
        }
        if (fn.type == "FunctionAssignmentNode"){ // if it is an assignment, we get the expression of the assignment
          fn=fn.expr;
        }
        console.log("Processing item ", i, " with function: ", fn, " and condition: ", ineq.toString());
        if ("op" in ineq){ //that is a single inequality or an equality
            if (ineq.op == "<=" || ineq.op ==">=" || ineq.op =="=="){ //one of the arguments is the variable "x"
                if (("name" in ineq.args[1]) && (ineq.args[1].name == "x")){ // we have a op x, with op in {<=, >=, ==}
                    v=ineq.args[0].evaluate(); // v is the value of a in a op x
                    fv=fn.evaluate({x:v});
                    if (isFinite(fv)){ // we only create the endpoint if the function has a finite value at that point
                      console.log("Creating closed endpoint at x=", v, " with y=", fv);
                      p=board.create("point", [v,fv], {cssClass: 'endpoint-closed', fixed:true, highlight:false, withLabel:false, size: pointSize});
                      endpoints.push(p);
                    }
                    if (ineq.op == "=="){ // if we have an equality, we add the x coordinate to the list of x-coordinates of isolated points
                        // console.log("Adding isolated point at x=", v);
                        func.pointOfInterests.push({
                            x: v,
                            y: fv,
                            type: "isolated"
                        });
                        // console.log("Function ", func);
                      }
                }else{ // we have x op a, with op in {<=, >=, ==}
                    v=ineq.args[1].evaluate(); // v is the value of a in x op a
                    fv=fn.evaluate({x:v});
                    if (isFinite(fv)){
                      console.log("Creating closed endpoint at x=", v, " with y=", fv);
                      p=board.create("point", [v,fv], {cssClass: 'endpoint-closed', fixed:true, highlight:false, withLabel:false, size: pointSize});
                      endpoints.push(p);
                    }
                    if (ineq.op == "=="){ // if we have an equality, we add the x coordinate to the list of x-coordinates of isolated points
                        // console.log("Adding isolated point at x=", v);
                        func.pointOfInterests.push({
                            x: v,
                            y: fn.evaluate({x:v}),
                            type: "isolated"
                        });
                        // console.log("Function ", func);
                    }
                }
            }
            if (ineq.op == "<" || ineq.op ==">" || ineq.op=="!="){ // this we fill in white, since it is an strict inequality
                if (("name" in ineq.args[1]) && (ineq.args[1].name == "x")){ // we have a op x, with op in {<,>}
                    v=ineq.args[0].evaluate(); // v is the value of a in a op x
                    fv = fn.evaluate({x:v});
                    if (ineq.op == "!="){
                      if (isNaN(fv)){// the point is not defined here, we try the mean of the values at the left and right of v
                        fv=(fn.evaluate({x:v-0.0000001})+fn.evaluate({x:v+0.0000001})/2);
                      }
                      // console.log("Possible value at x=", v, fv);
                      func.pointOfInterests.push({
                        x: v,
                        y: NaN,
                        type: "unequal"
                      });
                    }
                    // we do not create an open endpoint if there is another already created at the same coordinates
                    if (isFinite(fv) && !(endpoints.some(endpoint => endpoint.X() === v && endpoint.Y() === fv))){
                      console.log("Creating open endpoint at x=", v, " with y=", fv);
                      p=board.create("point", [v,fv], {cssClass: 'endpoint-open', fixed:true, highlight:false, withLabel:false, size: pointSize});
                      endpoints.push(p);
                    }
                }else{ // we have x op a, with op in {<, >}
                    v=ineq.args[1].evaluate(); // v is the value of a in x op a
                    let fv = fn.evaluate({x:v});
                    if (ineq.op == "!="){
                      if (isNaN(fv)){// the point is not defined here, we try the mean of the values at the left and right of v
                        fv=(fn.evaluate({x:v-0.0000001})+fn.evaluate({x:v+0.0000001})/2);
                      }
                      // console.log("Possible value at x=", v, fv);
                      func.pointOfInterests.push({
                        x: v,
                        y: NaN,
                        type: "unequal"
                      });
                    }
                    if (isFinite(fv) && !(endpoints.some(endpoint => endpoint.X() === v && endpoint.Y() === fv))){
                      console.log("Creating open endpoint at x=", v, " with y=", fv);
                      p=board.create("point", [v,fv], {cssClass: 'endpoint-open', fixed:true, highlight:false, withLabel:false, size: pointSize});
                      endpoints.push(p);
                    }
                }
            }
        }else{ // now we have a an inequality of the form a<=x<=b, a<x<=b, a<=x<b or a<x<b
            // the values a and b are the first and last arguments of the inequality
            a=ineq.params[0].evaluate(); // the value of a in a op x op b
            b=ineq.params[2].evaluate(); // the value of b in a op x op b
            // we should check here that conditionals are in the form smaller, smallerEq
            if (ineq.conditionals[0]=="smaller"){ // this is a smaller so we fill in white, since it is an strict inequality
              fv=fn.evaluate({x:a});
              if (isFinite(fv) && !(endpoints.some(endpoint => endpoint.X() === a && endpoint.Y() === fv))){
                console.log("Creating open endpoint at x=", a, " with y=", fv);
                p=board.create("point", [a,fv], {cssClass: 'endpoint-open', fixed:true, highlight:false, withLabel:false, size: pointSize});
                endpoints.push(p);
              }
            }else{  // this is a smallerEq so we fill in blue
              fv=fn.evaluate({x:a});
              if (isFinite(fv)){  
                console.log("Creating closed endpoint at x=", a, " with y=", fv);
                p=board.create("point", [a,fv], {cssClass: 'endpoint-closed', fixed:true, highlight:false, withLabel:false, size: pointSize});
                endpoints.push(p);
              }
            }
            if (ineq.conditionals[1]=="smaller"){ // this is a smaller so we fill in white, since it is an strict inequality
              fv=fn.evaluate({x:b});  
              if (isFinite(fv) && !(endpoints.some(endpoint => endpoint.X() === b && endpoint.Y() === fv))){
                console.log("Creating open endpoint at x=", b, " with y=", fv);
                p=board.create("point", [b,fv], {cssClass: 'endpoint-open', fixed:true, highlight:false, withLabel:false, size: pointSize});
                endpoints.push(p);
              }
            }else{ // this is a smallerEq so we fill in blue
              fv=fn.evaluate({x:b});
              if (isFinite(fv)){
                console.log("Creating closed endpoint at x=", b, " with y=", fv);
                p=board.create("point", [b,fv], {cssClass: 'endpoint-closed', fixed:true, highlight:false, withLabel:false, size: pointSize});
                endpoints.push(p);
              }
            }
        }
    }
    return endpoints; // we return the endpoints and the x-coordinates of isolated points, removing duplicates
}

// The line width factor (--af-stroke-scale) as React state. JSXGraph takes point
// sizes and tick lengths as plain numbers that CSS cannot reach, so they are
// multiplied by it. Reading it once is not enough: a theme switch is pure CSS
// and would not rebuild the board, leaving thick lines next to small points.
// Only the two attributes that can move the factor are watched -- Headless UI
// touches <html> whenever a dialog opens. An unchanged number skips the rebuild.
function useLineWidthScale() {
  const [scale, setScale] = useState(getLineWidthScale);

  useEffect(() => {
    const observer = new MutationObserver(() => setScale(getLineWidthScale()));
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["data-theme", "data-line-width"],
    });
    return () => observer.disconnect();
  }, []);

  return scale;
}

const GraphView = () => {
  const wrapperRef = useRef(null);
  const graphContainerRef = useRef(null);
  const boardRef = useRef(null);
  const { functionDefinitions, cursorCoords, setCursorCoords, setInputErrors, graphBounds, PlayFunction, playActiveRef, playSpeedRef, updateCursor, setUpdateCursor, setEvaluateFunctionAt, setPlayFunction, timerRef, stepSize, setExplorationMode, explorationMode, setDiscreteBatchValidStartX, mouseExplorationEnabled, mouseExplorationEnabledRef } = useGraphContext();
  const { announce } = useAnnouncement();
  const { getInstrumentByName } = useInstruments();
  let endpoints = [];
  let snapaccuracy;
  const graphObjectsRef = useRef(new Map()); // Store graph objects for each function
  const cursorsRef = useRef(new Map()); // Store cursors for each function
  const landmarkObjectsRef = useRef(new Map()); //Store landmark objects for each function
  const parsedExpressionsRef = useRef(new Map()); // Store parsed expressions
  const lastCursorPositionRef = useRef(null); // Store the last known cursor position
  const pendingStateUpdateRef = useRef(null); // Store pending state update
  const currentTimerRef = useRef(null); // Store the current timer ID
  const preservedCursorPositionsRef = useRef(new Map()); // Store cursor positions to preserve during function updates
  const lastTickDivisionRef = useRef(null); // Track last ticked division index
  const prevXRef = useRef(null); // Track previous x value globally
  const divisionPointsRef = useRef([]); // Store division points
  const lastTickIndexRef = useRef(null); // Track last ticked index globally
  const mouseTimeoutRef = useRef(null); // Track mouse movement timeout
  const handlersRef = useRef({}); // Store event handlers for cleanup
  // Multiplies every size JSXGraph takes as a plain number: points, landmarks,
  // the cursor and the tick lengths. Part of the board effect's dependencies, so
  // a change rebuilds the board with the new sizes.
  const lineWidthScale = useLineWidthScale();

  // Helper: map a Y value to a discrete pitch-class index for a given instrument
  const getDiscretePitchClassIndex = (y, instrumentConfig) => {
    if (
      y === null ||
      y === undefined ||
      typeof y !== "number" ||
      !isFinite(y) ||
      !instrumentConfig ||
      !instrumentConfig.availablePitchClasses ||
      instrumentConfig.availablePitchClasses.length === 0
    ) {
      return null;
    }

    const normalizedY = (y - graphBounds.yMin) / (graphBounds.yMax - graphBounds.yMin);
    const clampedNormalizedY = Math.max(0, Math.min(1, normalizedY));
    const rawIndex = Math.floor(clampedNormalizedY * instrumentConfig.availablePitchClasses.length);
    const clampedIndex = Math.max(0, Math.min(rawIndex, instrumentConfig.availablePitchClasses.length - 1));
    return clampedIndex;
  };

  //Function to create landmark symbols
  const createLandmarkSymbols = (board) => {
    // Clear existing landmark objects
    landmarkObjectsRef.current.forEach((landmarks, functionId) => {
      landmarks.forEach(landmarkObj => {
        if (landmarkObj && board.objects[landmarkObj.id]) {
          board.removeObject(landmarkObj);
        }
      });
    });
    landmarkObjectsRef.current.clear();

    // Get active functions and create landmarks
    const activeFunctions = getActiveFunctions(functionDefinitions);
    activeFunctions.forEach((func, funcIndex) => {
      const functionIndex = functionDefinitions.findIndex(f => f.id === func.id);
      const landmarks = getLandmarksN(functionDefinitions, functionIndex);
      const landmarkObjects = [];

      landmarks.forEach((landmark, landmarkIndex) => {
        const { x, y, shape, label } = landmark;
        const landmarkShape = shape || 'diamond';

        // Outside the try on purpose: the catch below falls back to these same
        // options, and a const declared inside the try does not exist there.
        const baseOptions = {
          fixed: true,
          highlight: false,
          withLabel: false,
          showInfobox: false,
          name: `landmark_${func.id}_${landmarkIndex}`,
          cssClass: `landmark-${landmarkShape}`,
          // JSXGraph's own default, spelled out so the cross and the fallback
          // scale along with the shapes that set their size below.
          size: 3 * lineWidthScale,
        };

        try {
          let landmarkObject;

          switch (landmarkShape) {
            case 'diamond':
              landmarkObject = board.create('point', [x, y], {
                ...baseOptions,
                face: '<>',
                size: 8 * lineWidthScale,
              });
              break;

            case 'triangle':
              landmarkObject = board.create('point', [x, y], {
                ...baseOptions,
                face: '^',
                size: 9 * lineWidthScale,
              });
              break;


            case 'square':
              landmarkObject = board.create('point', [x, y], {
                ...baseOptions,
                face: '[]',
                size: 6 * lineWidthScale,
              });
              break;

            default:
              // Fallback to cross
              landmarkObject = board.create('point', [x, y], {
                ...baseOptions,
                face: 'x'
              });
          }

          if (landmarkObject) {
            landmarkObjects.push(landmarkObject);

            // REMOVED: Label creation code
            // No longer creating text labels for landmarks
          }
        } catch (error) {
          console.warn(`Error creating landmark symbol for ${landmarkShape}:`, error);
          // Fallback to simple point
          const fallbackObject = board.create('point', [x, y], {
            ...baseOptions,
            face: 'x'
          });
          landmarkObjects.push(fallbackObject);
        }
      });

      if (landmarkObjects.length > 0) {
        landmarkObjectsRef.current.set(func.id, landmarkObjects);
      }
    });
  };

  useEffect(() => {
    const board = JXG.JSXGraph.initBoard("jxgbox", {
      boundingbox: [graphBounds.xMin, graphBounds.yMax, graphBounds.xMax, graphBounds.yMin],
      grid: {
        cssClass: "graph-grid",
        majorStep: stepSize
        // gridX: stepSize, // grid spacing for the x axis
        // gridY: stepSize, // grid spacing for the y axis
      },
      axis: {
        cssClass: "axis",
        needsRegularUpdate: true,
        highlight: false,
        // The real width, as drawn by CSS (--af-stroke-axis). JSXGraph sizes the
        // arrow heads from this attribute (default 1) and shortens the axis to fit
        // them, but the SVG marker grows with the CSS width -- with a mismatch the
        // tips stuck out of the view.
        strokeWidth: AXIS_STROKE_BASE_PX * lineWidthScale,
        highlightStrokeWidth: AXIS_STROKE_BASE_PX * lineWidthScale,
        ticks: {
          insertTicks: true,
          // Lengths in px. Their stroke already scales through CSS, so the
          // length has to follow too -- otherwise thick ticks turn into stubs.
          majorHeight: 5 * lineWidthScale,
          minorHeight: 3 * lineWidthScale,
          ticksDistance: stepSize, // Tick-Abstand anpassen
        },
      },
      // Tick labels must go here, not into `axis`: initBoard merges the
      // board's defaultAxes (fontSize 12) after `axis`, which would override
      // the size but keep the unit -- 12rem.
      // Offsets in px (JSXGraph default: x 3, y 6), a bit wider and growing
      // with the line width, since the tick marks get longer with it.
      defaultAxes: {
        x: { ticks: { label: { ...AXIS_LABEL_STYLE, offset: [0, -(7 + 3 * lineWidthScale)] } } },
        y: { ticks: { label: { ...AXIS_LABEL_STYLE, offset: [-(10 + 3 * lineWidthScale), 0] } } },
      },
      zoom: { enabled: false, needShift: false },
      pan: { enabled: false, needShift: false, needTwoFingers: true},
      showCopyright: false,
      showNavigation: false //hides arrows and zoom icons
      });

    board.removeEventHandlers(); // remove all event handlers
    board.addPointerEventHandlers(); // Re-enable pointer handlers for mouse movement

    // Add click prevention handler
    const container = document.getElementById('jxgbox');

    const preventClickHandler = (event) => {
      // Prevent all mouse clicks
      event.preventDefault();
      event.stopPropagation();
      return false;
    };

    // Add the event listeners to prevent clicks
    container.addEventListener('click', preventClickHandler, true);
    container.addEventListener('mousedown', preventClickHandler, true);
    container.addEventListener('mouseup', preventClickHandler, true);

    // Store the handler in the ref for cleanup
    handlersRef.current = { preventClickHandler };

    boardRef.current = board;
    snapaccuracy = 3/board.unitX;

    // Get active functions
    const activeFunctions = getActiveFunctions(functionDefinitions);

    // Preserve current cursor positions before clearing
    if (cursorCoords && Array.isArray(cursorCoords)) {
      cursorCoords.forEach(coord => {
        preservedCursorPositionsRef.current.set(coord.functionId, {
          x: parseFloat(coord.x),
          y: parseFloat(coord.y)
        });
      });
    }

    // Clear old objects and cursors
    graphObjectsRef.current.clear();
    cursorsRef.current.clear();
    landmarkObjectsRef.current.clear(); //Clear landmark objects
    parsedExpressionsRef.current.clear();

    // Where B playback starts: just inside the left edge of the visible chart.
    // Used only when the page opens and no cursor position exists yet.
    const openingX = clampX(graphBounds.xMin, graphBounds).x;

    // Create graph objects and cursors for each active function
    activeFunctions.forEach((func) => {
      let graphFormula;
      let expr;
      let hasError = false;

      // Check math spell and syntax
      let [exprResult, errList] = checkMathSpell(func);
      expr = exprResult;

      // console.log("List of errors: ",errList);

      // Clear all existing errors for this function first
      setInputErrors(prev => {
        const newErrors = { ...prev };
        // Remove all entries for this function (including part-specific errors)
        Object.keys(newErrors).forEach(key => {
          if (key === func.id || key.startsWith(`${func.id}_part_`)) {
            delete newErrors[key];
          }
        });
        return newErrors;
      });

      if (errList.length > 0) {
        // Process all errors, not just the first one
        let functionErrors = [];
        let conditionErrors = [];
        let generalError = null;

        errList.forEach(([errMMsg, errPos]) => {
          // console.log("Error in ", func.functionName, ":", errMMsg, " in ", errPos.toString());

          if (func.type === "piecewise_function") {
            // Check if errPos is an array of positions (for overlap errors)
            if (Array.isArray(errPos) && errPos.length > 0 && Array.isArray(errPos[0])) {
              // Multiple positions (e.g., overlap errors: [[0,1],[1,1]])
              errPos.forEach(([partIndex, fieldIndex]) => {
                if (fieldIndex === 0) {
                  // Function error
                  if (!functionErrors[partIndex]) functionErrors[partIndex] = [];
                  functionErrors[partIndex].push(errMMsg);
                } else {
                  // Condition error
                  if (!conditionErrors[partIndex]) conditionErrors[partIndex] = [];
                  conditionErrors[partIndex].push(errMMsg);
                }
              });
            } else if (Array.isArray(errPos) && errPos.length === 2 && typeof errPos[0] === 'number') {
              // Single specific part error: errPos = [partIndex, fieldIndex]
              const [partIndex, fieldIndex] = errPos;
              if (fieldIndex === 0) {
                // Function error
                if (!functionErrors[partIndex]) functionErrors[partIndex] = [];
                functionErrors[partIndex].push(errMMsg);
              } else {
                // Condition error
                if (!conditionErrors[partIndex]) conditionErrors[partIndex] = [];
                conditionErrors[partIndex].push(errMMsg);
              }
            } else {
              // General piecewise function error
              generalError = errMMsg;
            }
          } else {
            // Regular function error
            generalError = errMMsg;
          }
        });

        // Build error object for this function
        if (func.type === "piecewise_function") {
          setInputErrors(prev => ({
            ...prev,
            [func.id]: {
              functionErrors: functionErrors,
              conditionErrors: conditionErrors,
              generalError: generalError
            }
          }));
        } else {
          setInputErrors(prev => ({
            ...prev,
            [func.id]: {
              generalError: generalError
            }
          }));
        }

        hasError = true;
        expr = "0";
        graphFormula = 0;
      } else {
        // Clear errors if no issues found
        setInputErrors(prev => {
          const newErrors = { ...prev };
          delete newErrors[func.id];
          return newErrors;
        });

        try {
          graphFormula = board.jc.snippet(expr, true, "x", true);
        } catch (err) {
          console.error(`Error parsing expression for function ${func.id}: `, err);
          setInputErrors(prev => ({
            ...prev,
            [func.id]: {
              generalError: "Invalid function. Please check your input."
            }
          }));
          hasError = true;
          expr = "0";
          graphFormula = 0;
        }
      }

      // Store the parsed expression
      parsedExpressionsRef.current.set(func.id, expr);

      // Curve color: an explicit func.color takes precedence and is passed as
      // an attribute. Without one every curve uses the theme's main curve color
      // (.curve-1 -> --af-curve-1), set through a class so it recolors on a
      // theme switch without rebuilding the board.
      // The points come from sampleCurve, not from JSXGraph's plotting -- see there.
      const graphObject = board.create("curve", [[], []], {
        cssClass: func.color ? "curve" : "curve curve-1",
        fixed: true,
        highlight: false,
        ...(func.color ? { strokeColor: func.color } : {}),
      });
      const curveFormula = typeof graphFormula === "function" ? graphFormula : () => 0;
      const curveBreaks = !hasError && func.type === "piecewise_function"
        ? piecewiseBreaks(func.functionDef, text => math.evaluate(text.replaceAll("**", "^").replaceAll("nthroot", "nthRoot").replaceAll("ln", "log")))
        : [];
      let sampledView = null;
      graphObject.updateDataArray = function () {
        const [xMin, yMax, xMax, yMin] = board.getBoundingBox();
        const size = { width: board.canvasWidth, height: board.canvasHeight };
        // Every cursor move updates the board; only a new view needs new points
        const view = [xMin, xMax, yMin, yMax, size.width, size.height].join();
        if (view === sampledView) return;
        sampledView = view;
        const { xs, ys } = sampleCurve(curveFormula, { xMin, xMax, yMin, yMax }, size, curveBreaks);
        this.dataX = xs;
        this.dataY = ys;
      };
      graphObject.fullUpdate();

      // Create endpoints for piecewise functions
      if (expr !== "0") {
        try {
          const funcEndpoints = createEndPoints(func, board, 4 * lineWidthScale);
          endpoints = [...endpoints, ...funcEndpoints];
        } catch (endpointErr) {
          console.error(`Error creating endpoints for ${func.functionName}:`, endpointErr);
          // Update error if endpoint creation fails
          setInputErrors(prev => ({
            ...prev,
            [func.id]: {
              message: "Error creating piecewise endpoints. Please check your input.",
              isGeneral: true
            }
          }));
        }
      }

      //Create landmark symbols after all functions are created
      createLandmarkSymbols(board);

      // Find last known position for this function's cursor
      let preservedPos = preservedCursorPositionsRef.current.get(func.id);
      let lastPos = cursorCoords && Array.isArray(cursorCoords)
        ? cursorCoords.find(c => c.functionId === func.id)
        : undefined;

      let initialX = openingX;
      let initialY = 0;

      // Use preserved position if available, otherwise use current cursorCoords.
      // With neither, the cursor opens on the left edge (openingX).
      if (preservedPos) {
        initialX = preservedPos.x;
        initialY = preservedPos.y;
      } else if (lastPos) {
        initialX = parseFloat(lastPos.x);
        initialY = parseFloat(lastPos.y);
      } else {
        try {
          const y = board.jc.snippet(expr, true, "x", true)(openingX);
          if (typeof y === "number" && Number.isFinite(y)) initialY = y;
        } catch {
          // updateCursors below places the cursor on the curve
        }
      }

      // Create cursor for this function at its last known position, or the left edge
      // Without a per-function color the cursor draws in the theme's indicator
      // color through .cursor-themed.
      const cursor = board.create("point", [initialX, initialY], {
        cssClass: func.color ? "functionCursor" : "functionCursor cursor-themed",
        name: "",
        size: 5 * lineWidthScale,
        fixed: true,
        highlight: false,
        showInfobox: false,
        ...(func.color ? { fillColor: func.color, strokeColor: func.color } : {}),
      });

      // Store references
      graphObjectsRef.current.set(func.id, graphObject);
      cursorsRef.current.set(func.id, cursor);
    });


    // Calculate division points for the x axis based on stepSize
    const divisions = [];
    const firstTick = Math.ceil(graphBounds.xMin / stepSize) * stepSize;
    for (let x = firstTick; x <= graphBounds.xMax; x += stepSize) {
      divisions.push(x);
    }
    divisionPointsRef.current = divisions;
    lastTickDivisionRef.current = null; // Reset on bounds change

    const updateCursors = (x, mouseY = null) => {
      // Guard against board not being initialized
      if (!board || !board.jc) {
        console.warn("Board or board.jc not available for cursor update");
        return { x, blocked: null };
      }

      // Retrieve points of interest for snapping
      let l = [];
      activeFunctions.forEach(func => {
        func.pointOfInterests.forEach((point) =>{
          //console.log("New x of interest:", point.x);
          l.push(point.x);
        });
        //console.log("Points of interest: (x-coordinates)  ", l.toString());
      });

      const sl = l.filter(e => Math.abs(e-x) < snapaccuracy);
      const requestedX = sl.length > 0 ? sl[0] : x;

      // Keep the cursor inside the chart. `blockedEdge` records which border the
      // caller tried to cross, so the sonification can react to the attempt itself
      // rather than having to recognise the resulting position.
      const { x: snappedX, blocked: blockedEdge } = clampX(requestedX, graphBounds);

      // Store the current position immediately
      lastCursorPositionRef.current = { x: snappedX };

      // Off-screen parking spot for cursors whose function has no value here
      const offscreenY = graphBounds.yMax + (graphBounds.yMax - graphBounds.yMin);

      // Update all active cursors
      const cursorPositions = [];
      activeFunctions.forEach(func => {
        const cursor = cursorsRef.current.get(func.id);
        const graphObject = graphObjectsRef.current.get(func.id);
        const parsedExpr = parsedExpressionsRef.current.get(func.id);

        if (cursor && graphObject && parsedExpr) {
          try {
            const y = board.jc.snippet(parsedExpr, true, "x", true)(snappedX);
            // Coordinates are published at full precision: rounding them here used to
            // make them coarser than the border detection window at close zoom levels.
            // Consumers round for display. y is deliberately left unclamped, vertical
            // exits are reported by the no_y earcon instead.
            if (typeof y === 'number' && !isNaN(y) && isFinite(y)) {
              // Show cursor and update position
              cursor.show();
              cursor.setPositionDirectly(JXG.COORDS_BY_USER, [snappedX, y]);
              cursorPositions.push({
                functionId: func.id,
                x: snappedX,
                y: y,
                blockedEdge: blockedEdge,
                mouseY: mouseY
              });
            } else {
              console.warn(`Invalid y value for function ${func.id} at x=${snappedX}: ${y}`); // TODO That happens for "non-functions" -> maybe we should delete the warning?
              // Hide cursor visually but still pass the invalid y value for sonification
              cursor.hide();
              // Position cursor at a point outside the visible area when function is invalid
              cursor.setPositionDirectly(JXG.COORDS_BY_USER, [snappedX, offscreenY]);
              // Still pass the invalid y value to cursor positions for sonification detection
              cursorPositions.push({
                functionId: func.id,
                x: snappedX,
                y: y,
                blockedEdge: blockedEdge,
                mouseY: mouseY
              });
            }
          } catch (err) {
            console.error(`Error updating cursor for function ${func.id}:`, err);
            // Hide cursor but still update its position to keep exploration moving
            cursor.hide();
            // Position cursor at a point outside the visible area when function is invalid
            cursor.setPositionDirectly(JXG.COORDS_BY_USER, [snappedX, offscreenY]);
          }
        }
      });

      // Update audio immediately by calling setCursorCoords right away
      setCursorCoords(cursorPositions);

      // Always ensure we have a valid last position, even if no functions are valid
      if (cursorPositions.length === 0 && lastCursorPositionRef.current && lastCursorPositionRef.current.x !== snappedX) {
        // If no functions are valid but we have a last position, update it to current x
        lastCursorPositionRef.current = { x: snappedX };
      }

      // Clear any pending state update
      if (pendingStateUpdateRef.current) {
        clearTimeout(pendingStateUpdateRef.current);
      }

      // The delayed state update is no longer needed since we update immediately
      // But we keep the ref for potential future use
      pendingStateUpdateRef.current = null;

      board.update();

      // --- X axis tick logic (track last ticked index, no epsilon, not reset on resume) ---
      if (stepSize && stepSize > 0 && typeof x === 'number' && !isNaN(x)) {
        let n = Math.floor(x / stepSize);
        if (n !== lastTickIndexRef.current) {
          // tickSynth.triggerAttackRelease("C6", "16n"); // Removed tick synth
          lastTickIndexRef.current = n;
        }
      }

      return { x: snappedX, blocked: blockedEdge };
    };
    setUpdateCursor(() => updateCursors);

    // The same evaluation the cursor above uses, published so that dialogs reading a
    // point off the curve get the value that is actually drawn -- see GraphContext.
    setEvaluateFunctionAt(() => (functionId, x) => {
      const parsedExpr = parsedExpressionsRef.current.get(functionId);
      if (!boardRef.current || !parsedExpr) return undefined;

      try {
        const y = boardRef.current.jc.snippet(parsedExpr, true, "x", true)(x);
        return typeof y === 'number' && !isNaN(y) && isFinite(y) ? y : null;
      } catch (err) {
        console.warn(`Could not evaluate function ${functionId} at x=${x}:`, err);
        return null;
      }
    });

    // Update cursors to their preserved positions after recreation
    if (lastCursorPositionRef.current && lastCursorPositionRef.current.x !== undefined) {
      updateCursors(lastCursorPositionRef.current.x);
    }

    // Clear preserved positions after they've been used
    preservedCursorPositionsRef.current.clear();

    if (PlayFunction.active) {
      // console.log("Play mode activated!");

      // Set exploration mode based on the source
      if (PlayFunction.source === "play" || PlayFunction.source === "play_space") {
        setExplorationMode("batch");
      } else if (PlayFunction.source === "keyboard") {
        setExplorationMode("keyboard_smooth");
      }

      let startX;
      if (PlayFunction.source === "play") {
        startX = PlayFunction.speed > 0 ? graphBounds.xMin : graphBounds.xMax;
      } else if (PlayFunction.source === "keyboard" || PlayFunction.source === "play_space") {
        // Use the current cursor position if available, otherwise use last known position
        if (cursorCoords && cursorCoords.length > 0 && cursorCoords[0].x !== undefined) {
          startX = parseFloat(cursorCoords[0].x);
        } else if (lastCursorPositionRef.current && lastCursorPositionRef.current.x !== undefined) {
          startX = lastCursorPositionRef.current.x;
        } else {
          startX = PlayFunction.speed > 0 ? graphBounds.xMin : graphBounds.xMax;
        }
        // Clamp to bounds
        if (startX > graphBounds.xMax) startX = graphBounds.xMax;
        if (startX < graphBounds.xMin) startX = graphBounds.xMin;
      } else {
        startX = PlayFunction.speed > 0 ? graphBounds.xMin : graphBounds.xMax;
      }

      // When in discrete sonification and using batch sonification ("play" source),
      // calculate the valid start position (but don't move the cursor):
      // - after the first x-axis step (based on stepSize) AND
      // - after the first y pitch-class interval crossing;
      // exception: if all active functions stay within a single pitch class over the view,
      // only apply the first x-axis step without requiring a pitch-class crossing.
      // This valid start position is stored in context and used to control audio gain.
      if ((PlayFunction.source === "play" || PlayFunction.source === "play_space") && stepSize && stepSize > 0) {
        const activeFunctionsForBatch = getActiveFunctions(functionDefinitions);

        if (activeFunctionsForBatch.length > 0) {
          // Assume global sonification mode is determined by the active function's instrument
          const activeFunction = activeFunctionsForBatch[0];
          const activeFunctionIndex = functionDefinitions.findIndex(f => f.id === activeFunction.id);
          const instrumentName = getFunctionInstrumentN(functionDefinitions, activeFunctionIndex);
          const instrumentConfig = getInstrumentByName(instrumentName);

          if (instrumentConfig && instrumentConfig.instrumentType === InstrumentFrequencyType.discretePitchClassBased) {
            const direction = PlayFunction.speed >= 0 ? 1 : -1;
            const tolerance = boundaryWindows(graphBounds).insetX;
            const minMove = stepSize;
            const dx = stepSize / 10;

            // Collect parsed expressions for all active functions
            const activeFunctionData = activeFunctionsForBatch.map(func => {
              const expr = parsedExpressionsRef.current.get(func.id);
              if (!expr) return null;

              try {
                const evaluator = board.jc.snippet(expr, true, "x", true);
                return { func, expr, evaluator };
              } catch {
                return null;
              }
            }).filter(item => item !== null);

            if (activeFunctionData.length > 0) {
              // Compute initial pitch-class index for each function at the original startX
              const initialPitchByFunctionId = new Map();
              activeFunctionData.forEach(({ func, evaluator }) => {
                try {
                  const y = evaluator(startX);
                  if (typeof y === "number" && isFinite(y)) {
                    const pitchIndex = getDiscretePitchClassIndex(y, instrumentConfig);
                    if (pitchIndex !== null) {
                      initialPitchByFunctionId.set(func.id, pitchIndex);
                    }
                  }
                } catch {
                  // Ignore evaluation errors for initial position
                }
              });

              let simulatedX = startX;
              let travelled = 0;
              let foundPitchCrossAfterStep = false;
              let validStartX = startX;

              // Track if any function ever leaves its initial pitch class
              const hasPitchCrossSomewhere = new Map();
              activeFunctionData.forEach(({ func }) => {
                hasPitchCrossSomewhere.set(func.id, false);
              });

              const maxIterations = 2000;
              let iterations = 0;

              while (iterations < maxIterations) {
                iterations += 1;
                simulatedX += direction * dx;
                travelled += dx;

                // Stop if we would cross chart boundaries
                if (simulatedX <= graphBounds.xMin + tolerance || simulatedX >= graphBounds.xMax - tolerance) {
                  break;
                }

                // Evaluate all active functions at this simulated X
                let anyPitchClassChangedNow = false;

                activeFunctionData.forEach(({ func, evaluator }) => {
                  const initialPitchIndex = initialPitchByFunctionId.get(func.id);
                  if (initialPitchIndex === undefined) return;

                  try {
                    const y = evaluator(simulatedX);
                    if (typeof y !== "number" || !isFinite(y)) return;

                    const pitchIndex = getDiscretePitchClassIndex(y, instrumentConfig);
                    if (pitchIndex === null) return;

                    if (pitchIndex !== initialPitchIndex) {
                      anyPitchClassChangedNow = true;
                      hasPitchCrossSomewhere.set(func.id, true);
                    }
                  } catch {
                    // Ignore evaluation errors at this sample
                  }
                });

                // We only accept a new starting position once:
                // after we've moved at least one x step AND detected a pitch-class crossing.
                if (!foundPitchCrossAfterStep && travelled >= minMove && anyPitchClassChangedNow) {
                  foundPitchCrossAfterStep = true;
                  validStartX = simulatedX;
                  break;
                }
              }

              if (!foundPitchCrossAfterStep) {
                // Check if every function stayed in a single pitch class
                const allStayInSinglePitchClass = activeFunctionData.every(({ func }) => {
                  const initialPitchIndex = initialPitchByFunctionId.get(func.id);
                  // If we never had a valid initial pitch or never saw a crossing, treat as single-interval
                  if (initialPitchIndex === undefined) return true;
                  return hasPitchCrossSomewhere.get(func.id) === false;
                });

                if (allStayInSinglePitchClass) {
                  // Exception case: move only after the first x-axis step without requiring pitch-class crossing
                  let candidateX = startX + direction * minMove;
                  if (candidateX <= graphBounds.xMin + tolerance) {
                    candidateX = graphBounds.xMin + tolerance;
                  } else if (candidateX >= graphBounds.xMax - tolerance) {
                    candidateX = graphBounds.xMax - tolerance;
                  }
                  validStartX = candidateX;
                }
              }

              // Store the valid start position in context (but don't move the cursor)
              setDiscreteBatchValidStartX(validStartX);
            } else {
              // No valid function data, clear the valid start position
              setDiscreteBatchValidStartX(null);
            }
          } else {
            // Not discrete sonification, clear the valid start position
            setDiscreteBatchValidStartX(null);
          }
        } else {
          // No active functions, clear the valid start position
          setDiscreteBatchValidStartX(null);
        }
      } else {
        // Not batch mode or no stepSize, clear the valid start position
        setDiscreteBatchValidStartX(null);
      }

      PlayFunction.x = startX;
      currentTimerRef.current = setInterval(() => {
        // Guard against board not being initialized
        if (!board || !board.jc) {
          console.warn("Board not available for play function, stopping timer");
          clearInterval(currentTimerRef.current);
          currentTimerRef.current = null;
          setPlayFunction(prev => ({ ...prev, active: false }));
          return;
        }

        // From the ref, not from the captured PlayFunction: changing the speed replaces
        // that object, which this closure would never see.
        const currentSpeed = playSpeedRef.current;

        // Use direction to determine movement direction
        let actualSpeed;
        if (PlayFunction.source === "keyboard") {
          actualSpeed = Math.abs(currentSpeed) * PlayFunction.direction;
        } else if (PlayFunction.source === "play") {
          // For batch sonification, use the speed directly (positive = right, negative = left)
          actualSpeed = currentSpeed;
        } else {
          actualSpeed = currentSpeed;
        }
        PlayFunction.x += ((graphBounds.xMax - graphBounds.xMin) / (1000 / PlayFunction.interval)) * (actualSpeed / 100);

        // updateCursors owns the clamping, so the border it reports is authoritative
        const { x: reachedX, blocked } = updateCursors(PlayFunction.x);
        PlayFunction.x = reachedX;

        // Stop play function if we've reached the boundaries
        // For batch sonification, only stop when reaching the opposite boundary
        const shouldStop = PlayFunction.source === "play"
          ? (currentSpeed > 0 ? blocked === "right" : blocked === "left")
          : blocked !== null;

        if (shouldStop) {
          clearInterval(currentTimerRef.current);
          currentTimerRef.current = null;
          setPlayFunction(prev => ({ ...prev, active: false }));
          setExplorationMode("none");
        }
      }, PlayFunction.interval);
    } else {
      if (currentTimerRef.current !== null) {
        clearInterval(currentTimerRef.current);
        currentTimerRef.current = null;
      }
      // Use the last known position immediately. On first open that is the left edge.
      if (board && board.jc) {
        if (lastCursorPositionRef.current && lastCursorPositionRef.current.x !== undefined) {
          updateCursors(lastCursorPositionRef.current.x);
        } else {
          updateCursors(openingX);
        }
      }
    }

    // Soft gate: JSXGraph pointer listeners stay registered so the board still
    // tracks the pointer, but exploration (cursor + sonification) only runs when
    // mouseExplorationEnabled is true. Read from the ref so toggling does not
    // rebuild the board. Controlled by `toggle-mouse-exploration` in useCommands
    // ("Freeze Mouse" in the command palette).
    const moveHandler = (event) => {
      if (board && board.jc) {
        // Only handle mouse movement if exploration is enabled and playback is idle
        if (mouseExplorationEnabledRef.current && !playActiveRef.current) {
          cancelBoundsAnnouncement();
          setExplorationMode("mouse");
          const coords = board.getUsrCoordsOfMouse(event);
          const x = coords[0];
          const y = coords[1];
          updateCursors(x, y);

          // Reset exploration mode to "none" after a short delay when mouse stops moving
          clearTimeout(mouseTimeoutRef.current);
          mouseTimeoutRef.current = setTimeout(() => {
            setExplorationMode("none");
          }, 100); // 100ms delay
        }
      }
    };

    board.on("move", moveHandler, { passive: true });

    return () => {
      // Clear any running timer when component unmounts or dependencies change
      if (currentTimerRef.current !== null) {
        clearInterval(currentTimerRef.current);
        currentTimerRef.current = null;
      }
      // Clear mouse timeout
      if (mouseTimeoutRef.current !== null) {
        clearTimeout(mouseTimeoutRef.current);
        mouseTimeoutRef.current = null;
      }
      // Remove event handlers
      const container = document.getElementById('jxgbox');
      if (container) {
        container.removeEventListener('click', handlersRef.current.preventClickHandler, true);
        container.removeEventListener('mousedown', handlersRef.current.preventClickHandler, true);
        container.removeEventListener('mouseup', handlersRef.current.preventClickHandler, true);
      }
      board.off('move', moveHandler);

      board.unsuspendUpdate();
      JXG.JSXGraph.freeBoard(board);
    };
  }, [functionDefinitions, graphBounds, PlayFunction.active, PlayFunction.source, stepSize, lineWidthScale]);

  // Update playActiveRef when PlayFunction.active changes
  useEffect(() => {
    playActiveRef.current = PlayFunction.active;
  }, [PlayFunction.active]);

  // Keep the soft-toggle ref in step with state (same pattern as playActiveRef).
  useEffect(() => {
    mouseExplorationEnabledRef.current = mouseExplorationEnabled;
    // Leaving mouse exploration mid-move: stop sonification and drop the idle timer.
    if (!mouseExplorationEnabled) {
      if (mouseTimeoutRef.current !== null) {
        clearTimeout(mouseTimeoutRef.current);
        mouseTimeoutRef.current = null;
      }
      setExplorationMode((mode) => (mode === "mouse" ? "none" : mode));
    }
  }, [mouseExplorationEnabled, mouseExplorationEnabledRef, setExplorationMode]);

  // Same for the speed, which the running movement loop reads from the ref so a change
  // takes effect mid-movement instead of only on the next playback.
  useEffect(() => {
    playSpeedRef.current = PlayFunction.speed;
  }, [PlayFunction.speed, playSpeedRef]);

  useEffect(() => {
    if (boardRef.current) {
      boardRef.current.setBoundingBox([
        graphBounds.xMin,
        graphBounds.yMax,
        graphBounds.xMax,
        graphBounds.yMin,
      ]);
      boardRef.current.update();
    }
  }, [graphBounds]);

  // Focus the chart when component mounts
  useEffect(() => {
    if (wrapperRef.current) {
      wrapperRef.current.focus();
    }
  }, []);

  // Handle window resize using JSXGraph's resizeContainer method
  // Skip Firefox due to known JSXGraph resize bugs
  useEffect(() => {
    // Detect Firefox
    const isFirefox = navigator.userAgent.toLowerCase().indexOf('firefox') > -1;

    if (isFirefox) {
      // Skip resize handling for Firefox to avoid JSXGraph bugs
      return;
    }

    let resizeTimer;

    const handleResize = () => {
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(() => {
        if (boardRef.current && graphContainerRef.current) {
          try {
            // Check container dimensions before resizing
            const container = graphContainerRef.current;
            const width = container.clientWidth;
            const height = container.clientHeight;

            // Only resize if dimensions are valid
            if (width > 0 && height > 0 && !isNaN(width) && !isNaN(height)) {
              boardRef.current.resizeContainer();
              boardRef.current.update();
            }
          } catch (error) {
            // Silent fallback
          }
        }
      }, 200);
    };

    window.addEventListener('resize', handleResize);

    return () => {
      clearTimeout(resizeTimer);
      window.removeEventListener('resize', handleResize);
    };
  }, []);

  // useEffect(() => {
  //   const wrapper = wrapperRef.current;
  //   if (!wrapper) return;

  //   const handleKeyDown = (e) => {
  //     // only handle key events when the wrapper is focused
  //     if (document.activeElement !== wrapper) return;

  //     // ESCAPE to exit the application
  //     if (e.key === 'Escape') {
  //       wrapper.blur(); // Focus entfernen
  //       return;
  //     }

  //     // TAB to allow normal tabbing through elements
  //     if (e.key === 'Tab') {
  //       return; // Not preventing default to allow normal tabbing
  //     }



  //     // Only intercept graph-specific keys
  //     const graphKeys = ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown',];
  //     if (!graphKeys.includes(e.key)) {
  //       return; // Other keys are passed through normally
  //     }

  //     e.preventDefault();
  //     e.stopPropagation();

  //     switch (e.key) {
  //       case 'ArrowLeft':
  //         setPlayFunction(prev => ({ ...prev, source: "keyboard", active: true, direction: -1 }));
  //         break;
  //       case 'ArrowRight':
  //         setPlayFunction(prev => ({ ...prev, source: "keyboard", active: true, direction: 1 }));
  //         break;
  //     }
  //   };

  //   wrapper.addEventListener('keydown', handleKeyDown);
  //   return () => wrapper.removeEventListener('keydown', handleKeyDown);
  // }, []);

  // Get the currently active function name for aria-label
  const activeFunctions = getActiveFunctions(functionDefinitions);
  const activeFunction = activeFunctions.length > 0 ? activeFunctions[0] : null;
  const activeFunctionName = activeFunction ? activeFunction.functionName : 'No function';

  return (
    <div
      ref={wrapperRef}
      id="chart"
      role="application"
      tabIndex={0}
      aria-label={`Interactive graph. Currently active: ${activeFunctionName}`}
      style={{
        outline: 'none',
        width: "100%",
        height: "100%",
        border: '2px solid transparent',
        borderRadius: '4px',
        transition: 'border-color 0.2s ease'
      }}
      onFocus={(e) => {
        e.target.style.borderColor = 'var(--af-primary)';
        e.target.style.boxShadow = '0 0 0 2px var(--af-primary)';
      }}
      onPointerDown={() => {
        ensureToneStarted();
        // JSXGraph cancels pointerdown on the board, so a click would not move focus
        // here: keyboard input stayed with the last clicked button (e.g. Space muted
        // sound instead of playing). Focus explicitly so chart keys work again.
        if (document.activeElement !== wrapperRef.current) {
          wrapperRef.current?.focus({ preventScroll: true });
        }
      }}
      onBlur={(e) => {
        e.target.style.borderColor = 'transparent';
        e.target.style.boxShadow = 'none';
      }}
    >
      <div
        ref={graphContainerRef}
        aria-hidden="true"
        role="presentation"
        id="jxgbox"
        style={{ width: "100%", height: "100%", outline: 'none' }}
      />
    </div>
  );
};

export default GraphView;
