// SPDX-License-Identifier: MIT
pragma solidity ^0.8.37;

import {Script} from "forge-std/Script.sol";
import {console2} from "forge-std/console2.sol";
import {ImprintFactory} from "../src/imprint/ImprintFactory.sol";

/// Anvil helper. Reads a seed file and registers it. Does not touch OnPlate.
contract RegisterImprint is Script {
    function run() external {
        require(block.chainid != 1, "mainnet");
        address sender = vm.envAddress("SENDER");
        ImprintFactory factory = ImprintFactory(vm.envAddress("FACTORY"));
        string memory name = vm.envString("NAME");
        bytes memory seed = vm.readFileBinary(vm.envString("SEED"));
        bytes32 hash = keccak256(vm.readFileBinary(vm.envString("PHOTO")));
        vm.startBroadcast(sender);
        (uint256 id, address seedAddr) = factory.register(name, hash, seed);
        vm.stopBroadcast();
        console2.log("id", id);
        console2.log("seed", seedAddr);
        console2.log("bytes", seed.length);
    }
}
