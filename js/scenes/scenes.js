export default () => {
   return {
      enableSceneReloading: true,
      scenes: [ 
            // Follow the Coach: the ongoing project, extended every week
            { name: "coach"       , path: "./coach/coach.js"     , public: true },

            // HW2 games (single player). Commented-out scenes are kept in the repo but hidden from the menu.
            { name: "fishing"     , path: "./hw2/fishing.js"     , public: true },
            // { name: "puppetRescue", path: "./hw2/puppetRescue.js", public: true },
            // { name: "tinyPotionLab", path: "./hw2/tinyPotionLab.js", public: true },
            // HW5: the SO101 robot arm with graphical annotations
            { name: "armLab", path: "./hw5/armLab.js", public: true },
            { name: "pocketCity", path: "./hw5/pocketCity.js", public: true },
            // HW7: a 1/12 miniature of me and a house on a table; V switches between seeing it and being it
            { name: "miniature", path: "./hw6/miniature.js", public: true },
            // HW8: two players, one is the giant at the table and one is the 1/12 mini on it
            { name: "giantmini", path: "./hw8/giantMini.js", public: true },
            { name: "desktyping", path: "./hw9/deskTyping.js", public: true },
            { name: "myroom"    , path: "./hw11/room.js"     , public: true },
            { name: "inverted"  , path: "./hw11/invert.js"   , public: true },
            // HW3: a shared instrument built from message-passing operations
            { name: "echoGarden", path: "./hw3/echoGarden.js", public: true },
            // HW1
            // { name: "coachHW1"  , path: "./hw1/coach.js"            , public: true },   // as submitted for HW1
            { name: "marionette", path: "./hw1/marionette.js"       , public: true },
            // { name: "signalRoom", path: "./hw1/signalRoom.js"       , public: true },

            // Personal experiments
            // { name: "tentacle"  , path: "./playground/tentacle.js"  , public: true },
            // { name: "myFirst"   , path: "./playground/myFirst.js"   , public: true },
            // { name: "myWorld"   , path: "./playground/myWorld.js"   , public: true },

            // From class
            { name: "simple"   , path: "./simple.js"   , public: true },
            { name: "shapes"   , path: "./shapes.js"   , public: true },
            { name: "jointed"  , path: "./jointed.js"  , public: true },
            { name: "interact" , path: "./interact.js" , public: true },
            { name: "beam"     , path: "./beam.js"     , public: true },
            { name: "lines"    , path: "./lines.js"    , public: true },
            { name: "linefont" , path: "./linefont.js" , public: true },
            { name: "linefont2", path: "./linefont2.js", public: true },
            { name: "buddha"   , path: "./buddha.js"   , public: true },
            { name: "beamSphere", path: "./beamSphere.js", public: true },
            { name: "construct" , path: "./construct.js" , public: true },
            { name: "aiquery"   , path: "./aiquery.js"   , public: true },
            { name: "SO101"     , path: "./SO101.js"     , public: true },
            { name: "SO101_parts", path: "./SO101_parts.js", public: true },
            { name: "bouncing"   , path: "./bouncing.js"   , public: true },
            { name: "widgets"    , path: "./widgets.js"    , public: true },
            { name: "minime"     , path: "./minime.js"     , public: true },
            { name: "kbdEvents"  , path: "./kbdEvents.js"  , public: true },
            { name: "kbdEvents2" , path: "./kbdEvents2.js" , public: true },
            { name: "textEdit"   , path: "./textEdit.js"   , public: true },
            { name: "textEdit2"  , path: "./textEdit2.js"  , public: true },
      ]
   };
}
