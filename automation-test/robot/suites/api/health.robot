*** Settings ***
Documentation    API smoke tests using RequestsLibrary.
Variables        ../../variables/env_vars.py
Library          RequestsLibrary

Suite Setup      Create Api Session
Suite Teardown   Delete All Sessions

*** Test Cases ***
Root Health Returns Ok
    ${resp}=    GET On Session    api    /health
    Should Be Equal As Integers    ${resp.status_code}    200
    Should Contain    ${resp.text}    "status"
    Should Contain    ${resp.text}    ok

*** Keywords ***
Create Api Session
    Create Session    api    ${API_BASE_URL}    disable_warnings=1
