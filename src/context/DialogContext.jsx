// DialogContext.js
import React, { createContext, useContext, useState } from "react";
import EditFunctionDialog from "../components/ui/dialogs/EditFunctionDialog";
import ChangeGraphBoundDialog from "../components/ui/dialogs/ChangeGraphBoundDialog";
import GoToXDialog from "../components/ui/dialogs/GoToXDialog";
import QuickAddFunctionDialog from "../components/ui/dialogs/QuickAddFunctionDialog";
import ShowHideFunctionsDialog from "../components/ui/dialogs/ShowHideFunctionsDialog";
import MovementAdjustmentsDialog from "../components/ui/dialogs/MovementAdjustmentsDialog";
import ShareDialog from "../components/ui/dialogs/shareDialog";
import ExportJsonDialog from "../components/ui/dialogs/ExportJsonDialog";
import ImportJsonDialog from "../components/ui/dialogs/ImportJsonDialog";
import WelcomeDialog from "../components/ui/dialogs/WelcomeDialog";
import AboutDialog from "../components/ui/dialogs/AboutDialog";
import EditLandmarkDialog from "../components/ui/dialogs/EditLandmarkDialog";
import NavigationHelpDialog from "../components/ui/dialogs/NavigationHelpDialog";
import CustomizationDialog from "../components/ui/dialogs/CustomizationDialog";
import MixerDialog from "../components/ui/dialogs/MixerDialog";

const DialogContext = createContext();

export const useDialog = () => useContext(DialogContext);

export function DialogProvider({ children }) {
  const [dialog, setDialog] = useState({ type: null, props: {} });

  const openDialog = (type, props = {}) => setDialog({ type, props });
  const closeDialog = () => setDialog({ type: null, props: {} });

  const isDialogOpen = dialog.type !== null;
  // Check if edit function dialog is open
  const isEditFunctionDialogOpen = dialog.type === "edit-function";
  // Check if edit landmark dialog is open
  const isEditLandmarkDialogOpen = dialog.type === "edit-landmark";

  return (
    <DialogContext.Provider value={{ openDialog, closeDialog, isDialogOpen, isEditFunctionDialogOpen, isEditLandmarkDialogOpen }}>
      {children}

      <EditFunctionDialog
        isOpen={dialog.type === "edit-function"}
        onClose={closeDialog}
        {...dialog.props}
      />
      
      <ChangeGraphBoundDialog
        isOpen={dialog.type === "change-graph-bound"}
        onClose={closeDialog}
        {...dialog.props}
      />

      <GoToXDialog
        isOpen={dialog.type === "go-to-x"}
        onClose={closeDialog}
        {...dialog.props}
      />

      <QuickAddFunctionDialog
        isOpen={dialog.type === "quick-add-function"}
        onClose={closeDialog}
        {...dialog.props}
      />

      <ShowHideFunctionsDialog
        isOpen={dialog.type === "showHide-functions"}
        onClose={closeDialog}
        {...dialog.props}
      />

      <MovementAdjustmentsDialog
        isOpen={dialog.type === "movement-adjustments"}
        onClose={closeDialog}
        {...dialog.props}
      />

      <ShareDialog
        isOpen={dialog.type === "share"}
        onClose={closeDialog}
        {...dialog.props}
      />

      <ImportJsonDialog
        isOpen={dialog.type === "import-json"}
        onClose={closeDialog}
        {...dialog.props}
      />

      <ExportJsonDialog
        isOpen={dialog.type === "export-json"}
        onClose={closeDialog}
        {...dialog.props}
      />

      <WelcomeDialog
        isOpen={dialog.type === "welcome"}
        onClose={closeDialog}
        isAutoOpened={dialog.props?.isAutoOpened || false}
        {...dialog.props}
      />

      <AboutDialog
        isOpen={dialog.type === "about"}
        onClose={closeDialog}
        {...dialog.props}
      />

      <EditLandmarkDialog
        isOpen={dialog.type === "edit-landmark"}
        onClose={closeDialog}
        landmarkData={dialog.props?.landmarkData || null}
      />

      <NavigationHelpDialog
        isOpen={dialog.type === "navigation-help"}
        onClose={closeDialog}
        {...dialog.props}
      />

      <CustomizationDialog
        isOpen={dialog.type === "customization"}
        onClose={closeDialog}
        {...dialog.props}
      />

      <MixerDialog
        isOpen={dialog.type === "mixer"}
        onClose={closeDialog}
        {...dialog.props}
      />
    </DialogContext.Provider>
  );
}
