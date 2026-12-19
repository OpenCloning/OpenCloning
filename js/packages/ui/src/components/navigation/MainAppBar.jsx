import React from 'react';
import { AppBar, Box, Toolbar, Container, Button, Tooltip, IconButton, Menu, MenuItem } from '@mui/material';
import { Menu as MenuIcon } from '@mui/icons-material';
import { useDispatch } from 'react-redux';
import ButtonWithMenu, { menuItemProps } from './ButtonWithMenu';
import { downloadCloningStrategyAsSvg } from '@opencloning/utils/readNwrite';
import SelectExampleDialog from './SelectExampleDialog';
import SelectTemplateDialog from './SelectTemplateDialog';
import FeedbackDialog from './FeedbackDialog';
import { cloningActions } from '@opencloning/store/cloning';
import VersionDialog from './VersionDialog';
import useCloningAlerts from '../../hooks/useCloningAlerts';
import DownloadCloningStrategyDialog from '../DownloadCloningStrategyDialog';
import LoadCloningHistoryWrapper from '../LoadCloningHistoryWrapper';
import useCloningHistoryLoader from '../../hooks/useCloningHistoryLoader';
import useApplyCloningStrategyOrAsk from '../../hooks/useApplyCloningStrategyOrAsk';
import HistoryLoadedDialog from '../HistoryLoadedDialog';
import useLoadingTask from '../../hooks/useLoadingTask';
import GithubCornerRight from './GithubCornerRight';

const { setCurrentTab } = cloningActions;

// The guided tours are in the build only when VITE_ENABLE_GUIDED_TOURS is 'true' (see js/README.md): otherwise the
// condition is false at build time, and the bundler leaves out ToursSideTab, the tours and driver.js. This is the
// only import of the tours: keep it that way, or they end up in every build.
const ToursSideTab = import.meta.env.VITE_ENABLE_GUIDED_TOURS === 'true' ? React.lazy(() => import('./ToursSideTab').catch((e) => {
    // Without the tab, the app still works: a failed import would otherwise unmount it
    console.error('Could not load the guided tours', e);
    return { default: () => null };
  })) : null;

const DOCUMENTATION_URL = 'https://docs.opencloning.org';
const GITHUB_URL = 'https://github.com/OpenCloning/OpenCloning';
// Set at build time for the public instance only (see js/README.md): a self-hosted instance has its own operator,
// so it must not link to the policy of the public one
const PRIVACY_POLICY_URL = import.meta.env.VITE_PRIVACY_POLICY_URL;

// rem, not em or unitless: the height of the app bar must not depend on the page's body font
// (OpenCloning.jsx subtracts a fixed app bar height from 100vh)
const appNameSx = { fontSize: '3.5rem', lineHeight: '4.5rem', fontWeight: 200, textAlign: 'center' };

// The buttons of the app bar: large, spaced out, in the app bar's text colour
const appBarButtonsSx = { '& .MuiButtonBase-root': { fontSize: 'large', mx: 2.5, color: 'primary.contrastText' } };

function MainAppBar() {
  const [openExampleDialog, setOpenExampleDialog] = React.useState(false);
  const [openTemplateDialog, setOpenTemplateDialog] = React.useState(false);
  const [openFeedbackDialog, setOpenFeedbackDialog] = React.useState(false);
  const [openCloningStrategyDialog, setOpenCloningStrategyDialog] = React.useState(false);
  const [fileList, setFileList] = React.useState([]);
  const [openVersionDialog, setOpenVersionDialog] = React.useState(false);
  const [anchorEl, setAnchorEl] = React.useState(null);
  const openMenu = Boolean(anchorEl);

  const dispatch = useDispatch();
  const { addAlert } = useCloningAlerts();
  const { loadHistoryFromUrl } = useCloningHistoryLoader();
  const { applyOrAsk, pendingChoice } = useApplyCloningStrategyOrAsk();
  const withLoading = useLoadingTask();

  // Hidden input field, used to load files.
  const [fileInput, setFileInput] = React.useState(null);

  // The value is cleared in onFileChange, so the same file can be loaded again
  const openFileInput = () => fileInput.click();

  const fileMenu = [
    { display: 'Save cloning history to file', onClick: () => setOpenCloningStrategyDialog(true) },
    { display: 'Load cloning history from file', onClick: openFileInput },
    { display: 'Print cloning history to svg',
      onClick: async () => {
        await dispatch(setCurrentTab(0));
        downloadCloningStrategyAsSvg('history.svg');
      } },
  ];


  const loadExampleOrTemplate = async (url, isTemplate) => {
    const validated = await loadHistoryFromUrl(url, { isTemplate });
    if (!validated) {
      return;
    }
    // Asks before replacing the user's work
    await applyOrAsk(validated, { onApplied: () => dispatch(setCurrentTab(0)) });
  };

  const handleCloseDialog = async (url, isTemplate) => {
    setOpenExampleDialog(false);
    setOpenTemplateDialog(false);
    if (!url) {
      return;
    }
    try {
      await withLoading(() => loadExampleOrTemplate(url, isTemplate), `Loading ${isTemplate ? 'template' : 'example'}...`);
    } catch (e) {
      console.error(e);
      addAlert({ message: `Could not load the ${isTemplate ? 'template' : 'example'}`, severity: 'error' });
    }
  };

  // Items with href are rendered as links that open in a new tab
  const helpMenu = [
    { display: 'Newsletter', href: 'https://eepurl.com/h9-n71' },
    { display: 'About the project', href: GITHUB_URL },
    { display: 'GitHub repository', href: GITHUB_URL },
    { display: 'Demo videos', href: 'https://www.youtube.com/watch?v=n0hedzvpW88&list=PLpv3x-ensLZkJToD2E6ejefADmHcUPYSJ&index=1' },
    { display: 'App version', onClick: () => setOpenVersionDialog(true) },
    ...(PRIVACY_POLICY_URL ? [{ display: 'Privacy policy', href: PRIVACY_POLICY_URL }] : []),
  ];

  const onFileChange = async (event) => {
    const { files } = event.target;
    if (files[0].name.endsWith('.json') || files[0].name.endsWith('.zip')) {
      setFileList([...files]);
    } else {
      setFileList([]);
      addAlert({ message: 'Only JSON and zip files are accepted', severity: 'error' });
    }
    event.target.value = '';
  };

  // If you want to do something on page load, you can do it here.
  // React.useEffect(() => {
  //   const fetchExample = async () => {
  //     dispatch(setCurrentTab(3));
  //     // Wait for the primer designer to be rendered
  //     setTimeout(() => {
  //       // Click on button that says Open primer designer
  //       const primerDesignerButton = document.querySelector('.main-sequence-editor button');
  //       if (primerDesignerButton) {
  //         primerDesignerButton.click();
  //       }
  //     }, 300);
  //   };
  //   fetchExample();
  // }, []);

  const handleMenuOpen = (event) => {
    setAnchorEl(event.currentTarget);
  };

  const handleMenuClose = () => {
    setAnchorEl(null);
  };

  return (
    <AppBar position="static" className="app-bar">
      <Box className="app-name" sx={appNameSx}>OpenCloning</Box>
      <Tooltip title="View source code on GitHub" placement="left">
        <Box sx={{ display: { xs: 'none', md: 'flex' } }}>
          <Button
            className="github-corner"
            sx={{ position: 'fixed', top: 0, right: 0, p: 0 }}
            href={GITHUB_URL}
            target="_blank"
            rel="noopener noreferrer"
            aria-label="GitHub repository"
          >
            <GithubCornerRight />
          </Button>
        </Box>
      </Tooltip>
      <Container className="app-bar-container" sx={appBarButtonsSx}>
        <Toolbar variant="dense" sx={{ minHeight: 50, justifyContent: 'center' }}>
          {/* Mobile menu button and dropdown */}
          <Box sx={{ display: { xs: 'flex', md: 'none' } }}>
            <IconButton
              size="large"
              edge="start"
              color="inherit"
              aria-label="menu"
              onClick={handleMenuOpen}
            >
              <MenuIcon />
            </IconButton>
            <Menu
              anchorEl={anchorEl}
              open={openMenu}
              onClose={handleMenuClose}
              sx={{ display: { xs: 'block', md: 'none' } }}
            >
              {/* File and help menu items */}
              {[...fileMenu, ...helpMenu].map((item) => (
                <MenuItem key={item.display} {...menuItemProps(item, handleMenuClose)}>
                  {item.display}
                </MenuItem>
              ))}
              <MenuItem component="a" href={DOCUMENTATION_URL} target="_blank" rel="noopener noreferrer" onClick={handleMenuClose}>Documentation</MenuItem>
              <MenuItem onClick={() => { setOpenExampleDialog(true); handleMenuClose(); }}>Examples</MenuItem>
              <MenuItem onClick={() => { setOpenTemplateDialog(true); handleMenuClose(); }}>Templates</MenuItem>
              <MenuItem onClick={() => { setOpenFeedbackDialog(true); handleMenuClose(); }}>Feedback</MenuItem>
            </Menu>
          </Box>

          {/* Desktop buttons - hidden on mobile */}
          <Box sx={{ display: { xs: 'none', md: 'flex' }, gap: 1 }}>
            <ButtonWithMenu menuItems={fileMenu}>File</ButtonWithMenu>
            <input type="file" ref={setFileInput} hidden onChange={onFileChange} accept=".json,.zip" />
            {fileList && <LoadCloningHistoryWrapper fileList={fileList} clearFiles={() => setFileList([])} />}
            <ButtonWithMenu menuItems={helpMenu}>About</ButtonWithMenu>
            <Button href={DOCUMENTATION_URL} target="_blank" rel="noopener noreferrer">Documentation</Button>
            <Button onClick={() => setOpenExampleDialog(true)}>Examples</Button>
            <Button onClick={() => setOpenTemplateDialog(true)}>Templates</Button>
            <Button onClick={() => setOpenFeedbackDialog(true)}>Feedback</Button>
          </Box>

        </Toolbar>
      </Container>
      <SelectExampleDialog onClose={handleCloseDialog} open={openExampleDialog} />
      {/* Conditional, since we only want to make request to github if templates want to be used */}
      {openTemplateDialog && <SelectTemplateDialog onClose={handleCloseDialog} open={openTemplateDialog} />}
      {pendingChoice && <HistoryLoadedDialog fileLoaderFunctions={pendingChoice} />}
      <FeedbackDialog open={openFeedbackDialog} setOpen={setOpenFeedbackDialog} />
      {openCloningStrategyDialog && <DownloadCloningStrategyDialog open={openCloningStrategyDialog} setOpen={setOpenCloningStrategyDialog} />}
      <VersionDialog open={openVersionDialog} setOpen={setOpenVersionDialog} />
      {/* The guided tours, on the left edge of the page */}
      {ToursSideTab && <React.Suspense fallback={null}><ToursSideTab /></React.Suspense>}
    </AppBar>
  );
}

export default MainAppBar;
