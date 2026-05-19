*** Settings ***
Documentation    UI smoke tests using Browser library (Playwright).
Variables        ../../variables/env_vars.py
Library          Browser

Suite Setup      Open Ui Browser
Suite Teardown   Close Browser

*** Test Cases ***
Login Page Shows App Branding
    New Page    ${BASE_URL}/login
    Get Title    contains    Test Insight
    Get Text    css=body    contains    Test Insight

*** Keywords ***
Open Ui Browser
    New Browser    chromium    headless=${HEADLESS}
