// SPDX-License-Identifier: MIT
pragma solidity ^0.8.37;

import {Script} from "forge-std/Script.sol";
import {console2} from "forge-std/console2.sol";
import {ImprintFactory} from "../src/imprint/ImprintFactory.sol";
import {ImprintDecoder} from "../src/imprint/ImprintDecoder.sol";

/// Separate imprint factory. Does not call the OnPlate factory.
/// Refuses mainnet. Mainnet waits for DEPLOY MAINNET.
contract DeployImprint is Script {
    function run() external {
        require(block.chainid != 1, "mainnet");
        address sender = vm.envAddress("SENDER");
        bytes memory src = vm.readFileBinary("web/imprint-codec.js");
        require(src.length > 0 && src.length <= 24575, "decoder");
        vm.startBroadcast(sender);
        ImprintFactory factory = new ImprintFactory();
        ImprintDecoder decoder = new ImprintDecoder(src);
        factory.setDecoder(address(decoder));
        vm.stopBroadcast();
        console2.log("imprint factory", address(factory));
        console2.log("decoder", address(decoder));
        console2.log("decoder hash", vm.toString(decoder.sourceHash()));
    }
}
